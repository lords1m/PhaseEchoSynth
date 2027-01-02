cmake_minimum_required(VERSION 3.24)
project(PhaseEchoSynth VERSION 1.0.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set_property(GLOBAL PROPERTY USE_FOLDERS ON)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()
# the programs need no other files of Visual C++
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

# ---- engine: no JUCE ----
find_package(Threads REQUIRED)
add_library(pes_engine STATIC engine/json.cpp engine/params.cpp engine/shapes.cpp engine/mod.cpp engine/fx.cpp engine/kernel.cpp engine/kernel_sse.cpp engine/kernel_avx2.cpp engine/player.cpp engine/patch.cpp engine/synth.cpp)
target_include_directories(pes_engine PUBLIC engine)
target_link_libraries(pes_engine PUBLIC Threads::Threads)
if(MSVC)
  target_compile_options(pes_engine PRIVATE /W4 /wd4324 /fp:precise /utf-8)
  set_source_files_properties(engine/kernel_avx2.cpp PROPERTIES COMPILE_OPTIONS /arch:AVX2)
else()
  target_compile_options(pes_engine PRIVATE -Wall -Wextra -ffp-contract=off)
  set_source_files_properties(engine/kernel_avx2.cpp PROPERTIES COMPILE_OPTIONS -mavx2)
endif()
add_executable(pes-render cli/main.cpp)
target_link_libraries(pes-render PRIVATE pes_engine)
add_executable(pes-check-engine check/engine.cpp)
target_link_libraries(pes-check-engine PRIVATE pes_engine)
add_executable(pes-check-synth check/synth.cpp)
target_link_libraries(pes-check-synth PRIVATE pes_engine)
enable_testing()
add_test(NAME engine COMMAND pes-check-engine)
add_test(NAME synth COMMAND pes-check-synth)
find_program(NODE node)
if(NODE)
  add_test(NAME compare COMMAND ${NODE} ${CMAKE_CURRENT_SOURCE_DIR}/check/compare.mjs $<TARGET_FILE:pes-render>)
endif()

# ---- plugin and program: JUCE ----
option(PES_PLUGIN "Build the VST3 plugin and the program (needs JUCE)" ON)
option(PES_ASIO "ASIO in the program. Read LICENSES.md before you pass such a program on" OFF)
if(NOT PES_PLUGIN)
  return()
endif()
include(FetchContent)
# a copy that you have already: -DFETCHCONTENT_SOURCE_DIR_JUCE=C:/path/to/JUCE
FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 91ad83ae34a81e0833b1a2b0866f54846370ae53 GIT_SHALLOW FALSE GIT_PROGRESS TRUE) # 8.0.15
FetchContent_MakeAvailable(JUCE)

# WebView2: a small library that finds the runtime of Microsoft on the computer
if(WIN32)
  FetchContent_Declare(webview2 URL https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3485.44/microsoft.web.webview2.1.0.3485.44.nupkg
    URL_HASH SHA256=bc09150b179246ac90189649b13be8e6b11b3ac200e817e18df106e1f3cf489e DOWNLOAD_NAME webview2.zip SOURCE_DIR ${CMAKE_BINARY_DIR}/nuget/Microsoft.Web.WebView2)
  FetchContent_MakeAvailable(webview2)
  set(JUCE_WEBVIEW2_PACKAGE_LOCATION ${CMAKE_BINARY_DIR}/nuget CACHE PATH "" FORCE)
endif()

# The two pages of the web version, as files in the plugin. They need Node.js and "npm ci" in the folder above
set(REPO ${CMAKE_CURRENT_SOURCE_DIR}/..)
set(PAGE ${CMAKE_CURRENT_BINARY_DIR}/page)
find_program(NODE node REQUIRED)
if(NOT EXISTS ${REPO}/node_modules/esbuild)
  message(FATAL_ERROR "Do \"npm ci\" in the folder of the web version first: the user interface of the plugin is its page.")
endif()
file(GLOB_RECURSE PAGE_SOURCES CONFIGURE_DEPENDS ${REPO}/src/* ${REPO}/midi/*)
add_custom_command(OUTPUT ${PAGE}/index.html ${PAGE}/info.html COMMAND ${NODE} build.mjs --native ${PAGE} WORKING_DIRECTORY ${REPO} DEPENDS ${PAGE_SOURCES} ${REPO}/build.mjs ${REPO}/package-lock.json VERBATIM)
juce_add_binary_data(pes_page SOURCES ${PAGE}/index.html ${PAGE}/info.html)

# The two codes and the name of the company make the number of the plugin: projects of the host lose the plugin when they change
juce_add_plugin(PhaseEchoSynth
  PRODUCT_NAME "PhaseEchoSynth"
  COMPANY_NAME "PhaseEchoSynth"
  BUNDLE_ID "app.phaseechosynth.synth"
  PLUGIN_MANUFACTURER_CODE PhEs
  PLUGIN_CODE Pes1
  DESCRIPTION "Phase echo synthesizer"
  FORMATS VST3 Standalone
  IS_SYNTH TRUE
  NEEDS_MIDI_INPUT TRUE
  NEEDS_WEB_BROWSER TRUE
  NEEDS_WEBVIEW2 TRUE
  VST3_CATEGORIES Instrument Synth
  VST3_AUTO_MANIFEST FALSE
  COPY_PLUGIN_AFTER_BUILD FALSE)
target_sources(PhaseEchoSynth PRIVATE plugin/Processor.cpp plugin/Editor.cpp)
target_sources(PhaseEchoSynth_Standalone PRIVATE plugin/Standalone.cpp)
target_compile_definitions(PhaseEchoSynth PUBLIC
  JUCE_WEB_BROWSER=1 JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0 JUCE_REPORT_APP_USAGE=0
  JUCE_USE_CUSTOM_PLUGIN_STANDALONE_APP=1 JUCE_ASIO=$<BOOL:${PES_ASIO}>)
target_link_libraries(PhaseEchoSynth PRIVATE pes_engine pes_page juce::juce_audio_utils juce::juce_gui_extra PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
if(NOT MSVC)
  add_library(pes_flags INTERFACE) # after the flags of JUCE: the engine compares values that it has copied before
  target_compile_options(pes_flags INTERFACE -Wno-float-equal)
  target_link_libraries(PhaseEchoSynth PUBLIC pes_flags)
endif()

# the licences of the libraries go with the plugin
set(VST3_RESOURCES "$<TARGET_FILE_DIR:PhaseEchoSynth_VST3>/../Resources")
add_custom_command(TARGET PhaseEchoSynth_VST3 POST_BUILD
  COMMAND ${CMAKE_COMMAND} -E make_directory ${VST3_RESOURCES}
  COMMAND ${CMAKE_COMMAND} -E copy_if_different ${CMAKE_CURRENT_SOURCE_DIR}/THIRD-PARTY-LICENSES.txt ${CMAKE_CURRENT_SOURCE_DIR}/LICENSES.md ${VST3_RESOURCES} VERBATIM)

foreach(name plugin window)
  add_executable(pes-check-${name} check/${name}.cpp)
  target_link_libraries(pes-check-${name} PRIVATE PhaseEchoSynth pes_engine juce::juce_audio_utils juce::juce_gui_extra)
  target_include_directories(pes-check-${name} PRIVATE $<TARGET_PROPERTY:PhaseEchoSynth,INCLUDE_DIRECTORIES>)
  target_compile_definitions(pes-check-${name} PRIVATE $<TARGET_PROPERTY:PhaseEchoSynth,COMPILE_DEFINITIONS>)
endforeach()
add_test(NAME plugin COMMAND pes-check-plugin) # pes-check-window needs a screen and the WebView: see .github/workflows/native.yml

// A very small test frame.
#pragma once
#include <cstdio>
#include <functional>
#include <string>
#include <vector>

namespace check {
struct Case { const char* name; std::function<void()> f; };
inline std::vector<Case>& cases() { static std::vector<Case> c; return c; }
inline int& errors() { static int n = 0; return n; }
struct Add { Add(const char* n, std::function<void()> f) { cases().push_back({n, std::move(f)}); } };
inline void fail(const char* file, int line, const std::string& what) { std::printf("    %s:%d: %s\n", file, line, what.c_str()); errors()++; }
// argument: only the tests whose name contains this text
inline int run(int argc, char** argv) {
  int bad = 0, n = 0;
  for (auto& c : cases()) {
    if (argc > 1 && std::string(c.name).find(argv[1]) == std::string::npos) continue;
    const int e = errors();
    c.f();
    n++;
    bad += errors() != e;
    std::printf("%s %s\n", errors() == e ? "ok  " : "FAIL", c.name);
    std::fflush(stdout);
  }
  std::printf("%d tests, %d failed\n", n, bad);
  return bad || !n ? 1 : 0;
}
} // namespace check
#define CHECK_CAT2(a, b) a##b
#define CHECK_CAT(a, b) CHECK_CAT2(a, b)
#define TEST(name) static void CHECK_CAT(test_, __LINE__)(); static const check::Add CHECK_CAT(add_, __LINE__)(name, CHECK_CAT(test_, __LINE__)); static void CHECK_CAT(test_, __LINE__)()
#define EXPECT(x) do { if (!(x)) check::fail(__FILE__, __LINE__, #x); } while (0)
#define EXPECT_MSG(x, text) do { if (!(x)) check::fail(__FILE__, __LINE__, std::string(#x) + ": " + (text)); } while (0)

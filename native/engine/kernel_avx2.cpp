// This file has its own compiler flags (AVX2). kernel.cpp calls it only when the processor has these instructions.
#include <initializer_list>
#include <immintrin.h>
namespace pes { namespace {
struct V { __m256 a; };
inline V all(float v) { return {_mm256_set1_ps(v)}; }
inline V load(const float* p) { return {_mm256_load_ps(p)}; }
inline void store(float* p, V v) { _mm256_store_ps(p, v.a); }
inline V operator+(V x, V y) { return {_mm256_add_ps(x.a, y.a)}; }
inline V operator-(V x, V y) { return {_mm256_sub_ps(x.a, y.a)}; }
inline V operator*(V x, V y) { return {_mm256_mul_ps(x.a, y.a)}; }
inline __m256 halves(__m256 x) { return _mm256_castpd_ps(_mm256_permute4x64_pd(_mm256_castps_pd(x), 0xD8)); }
inline void pairs(const float* p, V& r, V& i) { const __m256 a = _mm256_loadu_ps(p), b = _mm256_loadu_ps(p + 8); r = {halves(_mm256_shuffle_ps(a, b, 0x88))}; i = {halves(_mm256_shuffle_ps(a, b, 0xDD))}; }
inline void unpairs(float* p, V r, V i) { const __m256 a = _mm256_unpacklo_ps(r.a, i.a), b = _mm256_unpackhi_ps(r.a, i.a); _mm256_storeu_ps(p, _mm256_permute2f128_ps(a, b, 0x20)); _mm256_storeu_ps(p + 8, _mm256_permute2f128_ps(a, b, 0x31)); }
inline V expo(V v) {
  __m256 x = _mm256_max_ps(v.a, _mm256_set1_ps(-87.f));
  const __m256i n = _mm256_cvtps_epi32(_mm256_mul_ps(x, _mm256_set1_ps(1.44269504088896341f)));
  const __m256 f = _mm256_cvtepi32_ps(n);
  x = _mm256_sub_ps(_mm256_sub_ps(x, _mm256_mul_ps(f, _mm256_set1_ps(.693359375f))), _mm256_mul_ps(f, _mm256_set1_ps(-2.12194440e-4f)));
  __m256 y = _mm256_set1_ps(1.9875691500e-4f);
  for (const float c : {1.3981999507e-3f, 8.3334519073e-3f, 4.1665795894e-2f, 1.6666665459e-1f, 5.0000001201e-1f, 1.f, 1.f}) y = _mm256_add_ps(_mm256_mul_ps(y, x), _mm256_set1_ps(c));
  return {_mm256_mul_ps(y, _mm256_castsi256_ps(_mm256_slli_epi32(_mm256_add_epi32(n, _mm256_set1_epi32(127)), 23)))};
}
} }
#include "kernel_rows.inl"
namespace pes { void kernelRowsAvx2(const Job& j, int c, Scratch& s) { rowsOf(j, c, s); _mm256_zeroupper(); } }

#include <initializer_list>
#include <emmintrin.h>
namespace pes { namespace {
struct V { __m128 a, b; };
inline V all(float v) { const __m128 x = _mm_set1_ps(v); return {x, x}; }
inline V load(const float* p) { return {_mm_load_ps(p), _mm_load_ps(p + 4)}; }
inline void store(float* p, V v) { _mm_store_ps(p, v.a); _mm_store_ps(p + 4, v.b); }
inline V operator+(V x, V y) { return {_mm_add_ps(x.a, y.a), _mm_add_ps(x.b, y.b)}; }
inline V operator-(V x, V y) { return {_mm_sub_ps(x.a, y.a), _mm_sub_ps(x.b, y.b)}; }
inline V operator*(V x, V y) { return {_mm_mul_ps(x.a, y.a), _mm_mul_ps(x.b, y.b)}; }
// (real, imaginary) of eight rows ↔ two vectors
inline void pairs(const float* p, V& r, V& i) {
  const __m128 a = _mm_loadu_ps(p), b = _mm_loadu_ps(p + 4), c = _mm_loadu_ps(p + 8), d = _mm_loadu_ps(p + 12);
  r = {_mm_shuffle_ps(a, b, 0x88), _mm_shuffle_ps(c, d, 0x88)};
  i = {_mm_shuffle_ps(a, b, 0xDD), _mm_shuffle_ps(c, d, 0xDD)};
}
inline void unpairs(float* p, V r, V i) { _mm_storeu_ps(p, _mm_unpacklo_ps(r.a, i.a)); _mm_storeu_ps(p + 4, _mm_unpackhi_ps(r.a, i.a)); _mm_storeu_ps(p + 8, _mm_unpacklo_ps(r.b, i.b)); _mm_storeu_ps(p + 12, _mm_unpackhi_ps(r.b, i.b)); }
inline __m128 exp4(__m128 x) { // for x ≤ 0
  x = _mm_max_ps(x, _mm_set1_ps(-87.f));
  const __m128i n = _mm_cvtps_epi32(_mm_mul_ps(x, _mm_set1_ps(1.44269504088896341f)));
  const __m128 f = _mm_cvtepi32_ps(n);
  x = _mm_sub_ps(_mm_sub_ps(x, _mm_mul_ps(f, _mm_set1_ps(.693359375f))), _mm_mul_ps(f, _mm_set1_ps(-2.12194440e-4f)));
  __m128 y = _mm_set1_ps(1.9875691500e-4f);
  for (const float c : {1.3981999507e-3f, 8.3334519073e-3f, 4.1665795894e-2f, 1.6666665459e-1f, 5.0000001201e-1f, 1.f, 1.f}) y = _mm_add_ps(_mm_mul_ps(y, x), _mm_set1_ps(c));
  return _mm_mul_ps(y, _mm_castsi128_ps(_mm_slli_epi32(_mm_add_epi32(n, _mm_set1_epi32(127)), 23)));
}
inline V expo(V v) { return {exp4(v.a), exp4(v.b)}; }
} }
#include "kernel_rows.inl"
namespace pes { void kernelRowsSse(const Job& j, int c, Scratch& s) { rowsOf(j, c, s); } }

/* Rebuild with clang 17:
clang --target=wasm32 -O3 -nostdlib -ffp-contract=off -fno-fast-math -msimd128 -DUSE_SIMD -Wl,--no-entry -Wl,--export=refs_ptr -Wl,--export=queries_ptr -Wl,--export=ref_meta_ptr -Wl,--export=query_meta_ptr -Wl,--export=out_ptr -Wl,--export=rank -Wl,--initial-memory=5242880 -Wl,--max-memory=5242880 -Wl,--strip-all tools/recognition-coarse-screen.c -o recognition-coarse-screen.wasm
SHA256: 5681a2947388399f0834bfc7ed4609aec463cfbc405a7aeb01edc91052244507
*/
#include <stdint.h>
#ifdef USE_SIMD
#include <wasm_simd128.h>
#endif
#define R 1024
#define Q 150
#define M 396
#define I 192
#define S (M+I+M)
static float refs[R][S], queries[Q][S];
static double ref_meta[R][2], query_meta[Q][2], output[R];
__attribute__((visibility("default"))) uintptr_t refs_ptr(void){return (uintptr_t)refs;}
__attribute__((visibility("default"))) uintptr_t queries_ptr(void){return (uintptr_t)queries;}
__attribute__((visibility("default"))) uintptr_t ref_meta_ptr(void){return (uintptr_t)ref_meta;}
__attribute__((visibility("default"))) uintptr_t query_meta_ptr(void){return (uintptr_t)query_meta;}
__attribute__((visibility("default"))) uintptr_t out_ptr(void){return (uintptr_t)output;}
static inline double dot(const float *a,const float *b,int n){double s=0;int j=0;
#ifdef USE_SIMD
 for(;j+3<n;j+=4){v128_t av=wasm_v128_load(a+j),bv=wasm_v128_load(b+j);v128_t lo=wasm_f64x2_mul(wasm_f64x2_promote_low_f32x4(av),wasm_f64x2_promote_low_f32x4(bv));v128_t hi=wasm_f64x2_mul(wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(av,av,2,3,0,1)),wasm_f64x2_promote_low_f32x4(wasm_i32x4_shuffle(bv,bv,2,3,0,1)));s+=wasm_f64x2_extract_lane(lo,0);s+=wasm_f64x2_extract_lane(lo,1);s+=wasm_f64x2_extract_lane(hi,0);s+=wasm_f64x2_extract_lane(hi,1);}
#else
 for(;j+7<n;j+=8){s+=(double)a[j]*b[j];s+=(double)a[j+1]*b[j+1];s+=(double)a[j+2]*b[j+2];s+=(double)a[j+3]*b[j+3];s+=(double)a[j+4]*b[j+4];s+=(double)a[j+5]*b[j+5];s+=(double)a[j+6]*b[j+6];s+=(double)a[j+7]*b[j+7];}
#endif
 for(;j<n;j++)s+=(double)a[j]*b[j];return s;}
// Fast screening only. All winning scores use the original f64 sequence.
// For normalized vectors with norm <= 1.000001, sum(abs(a*b)) <=
// 1.000003. Each lane has <=99 adds + one product rounding per term.
// gamma_100 at binary32 u=2^-24 is < 6e-6; f64 horizontal sum and
// underflow errors are negligible here. 1e-4 is a conservative bound.
// The raw distance is computed in original f64 order before the second
// bound. The legacy f64 gates still apply to every potential winner.
#ifdef NUVELL_SEEDED_SCREEN
// Four independent lanes-of-lanes reduce the dependency chain in the
// approximate rejector. Each original 99-term lane is split into at
// most 25 terms, combined in two additions plus a final <=3 terms.
// The existing conservative 1e-4 bound remains valid (fewer roundings
// on each path than the original gamma_100 estimate).
static inline double approx(const float*a,const float*b,int n){
 v128_t v=wasm_f32x4_splat(0),v1=v,v2=v,v3=v;int j=0;
 for(;j+15<n;j+=16){
  v=wasm_f32x4_add(v,wasm_f32x4_mul(wasm_v128_load(a+j),wasm_v128_load(b+j)));
  v1=wasm_f32x4_add(v1,wasm_f32x4_mul(wasm_v128_load(a+j+4),wasm_v128_load(b+j+4)));
  v2=wasm_f32x4_add(v2,wasm_f32x4_mul(wasm_v128_load(a+j+8),wasm_v128_load(b+j+8)));
  v3=wasm_f32x4_add(v3,wasm_f32x4_mul(wasm_v128_load(a+j+12),wasm_v128_load(b+j+12)));
 }
 v=wasm_f32x4_add(wasm_f32x4_add(v,v1),wasm_f32x4_add(v2,v3));
 for(;j<n;j+=4)v=wasm_f32x4_add(v,wasm_f32x4_mul(wasm_v128_load(a+j),wasm_v128_load(b+j)));
 return (double)wasm_f32x4_extract_lane(v,0)+wasm_f32x4_extract_lane(v,1)+wasm_f32x4_extract_lane(v,2)+wasm_f32x4_extract_lane(v,3);
}
static inline double evaluate(int r,int q,double best,double bound){
 if(bound<best)return best;
 double ms=query_meta[q][0]+ref_meta[r][0]-2*dot(queries[q]+M+I,refs[r]+M+I,M)/M;if(ms<0)ms=0;double penalty=.15*__builtin_sqrt(ms)/75;
 if(bound-penalty<best)return best;
 double c=dot(queries[q],refs[r],M);if(.7*c+.3*query_meta[q][1]*ref_meta[r][1]+1e-9<best)return best;
 double c2=dot(queries[q]+M,refs[r]+M,I),upper=.7*c+.3*c2;if(upper+1e-9<best)return best;double v=upper-penalty;return v>best?v:best;
}
__attribute__((visibility("default"))) int rank(int nr,int nq){
 if(nr<1||nr>R||nq<1||nq>Q)return 0;
 for(int r=0;r<nr;r++){
  double bounds[Q],top=-__builtin_inf(),best=-__builtin_inf();int first=0;
  // Seed with one exact score, not the approximate bound. Every variant
  // remains eligible. Only provable non-winners are skipped thereafter.
  for(int q=0;q<nq;q++){
   double ac=approx(queries[q],refs[r],M),ai=approx(queries[q]+M,refs[r]+M,I);
   bounds[q]=.7*ac+.3*ai+0.0001;if(bounds[q]>top){top=bounds[q];first=q;}
  }
  best=evaluate(r,first,best,top);
  for(int q=0;q<nq;q++)if(q!=first)best=evaluate(r,q,best,bounds[q]);
  output[r]=best;
 }
 return nr;
}
#else
static inline double approx(const float *a,const float *b,int n){v128_t v=wasm_f32x4_splat(0);for(int j=0;j<n;j+=4)v=wasm_f32x4_add(v,wasm_f32x4_mul(wasm_v128_load(a+j),wasm_v128_load(b+j)));return (double)wasm_f32x4_extract_lane(v,0)+wasm_f32x4_extract_lane(v,1)+wasm_f32x4_extract_lane(v,2)+wasm_f32x4_extract_lane(v,3);}
__attribute__((visibility("default"))) int rank(int nr,int nq){if(nr<1||nr>R||nq<1||nq>Q)return 0;for(int r=0;r<nr;r++){double best=-__builtin_inf();for(int q=0;q<nq;q++){
 double ac=approx(queries[q],refs[r],M),ai=approx(queries[q]+M,refs[r]+M,I);double bound=.7*ac+.3*ai+0.0001;
 if(bound<best)continue;
 double ms=query_meta[q][0]+ref_meta[r][0]-2*dot(queries[q]+M+I,refs[r]+M+I,M)/M;if(ms<0)ms=0;double penalty=.15*__builtin_sqrt(ms)/75;
 if(bound-penalty<best)continue;
 double c=dot(queries[q],refs[r],M);if(.7*c+.3*query_meta[q][1]*ref_meta[r][1]+1e-9<best)continue;double c2=dot(queries[q]+M,refs[r]+M,I),upper=.7*c+.3*c2;if(upper+1e-9<best)continue;double v=upper-penalty;if(v>best)best=v;}output[r]=best;}return nr;}

#endif

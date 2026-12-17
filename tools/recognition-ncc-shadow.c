/* Shadow-only FFT normalized RGB correlation, 128x128 padded.
 * 104x104 reference, per-channel means, valid translations only.
 * Never used by recognition-worker or registration. */
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif
#define N 128
#define NN (N*N)
#define SLOTS 16
typedef struct {float re,im;} Complex;
static Complex ref[3][NN],tpl[SLOTS][3][NN],work[NN];
static float cr[N],ci[N];static int rev[N];
static unsigned char refRGB[104*104*3],tplRGB[104*104*3];
static double sums[3][105*105],sq[105*105],ts[SLOTS][3],tvar[SLOTS];
static int tw[SLOTS],th[SLOTS],ready;
#define EXPORT(name) __attribute__((export_name(name)))
EXPORT("ref_ptr") unsigned char* ref_ptr(void){return refRGB;}
EXPORT("tpl_ptr") unsigned char* tpl_ptr(void){return tplRGB;}
EXPORT("init") void init(void){
 double x=1,y=0;
 for(int i=0;i<N;i++){cr[i]=(float)x;ci[i]=(float)y;double a=x*.9987954562051724+y*.049067674327418015;y=y*.9987954562051724-x*.049067674327418015;x=a;int z=i,r=0;for(int b=0;b<7;b++){r=(r<<1)|(z&1);z>>=1;}rev[i]=r;}
 ready=1;
}
static void fft1(Complex*a,int stride,int inverse){
 for(int i=0;i<N;i++){int j=rev[i];if(i<j){Complex t=a[i*stride];a[i*stride]=a[j*stride];a[j*stride]=t;}}
 for(int n=2;n<=N;n*=2){int half=n/2,step=N/n;for(int i=0;i<N;i+=n)for(int j=0;j<half;j++){
  Complex u=a[(i+j)*stride],v=a[(i+j+half)*stride];float r=cr[j*step],im=inverse?-ci[j*step]:ci[j*step];float x=v.re*r-v.im*im,y=v.re*im+v.im*r;
  a[(i+j)*stride]=(Complex){u.re+x,u.im+y};a[(i+j+half)*stride]=(Complex){u.re-x,u.im-y};
 }}
}
#ifdef __wasm_simd128__
// Two complex butterflies across adjacent columns in parallel. All
// operations and per-lane rounding follow the scalar butterfly.
// Pair contiguous row butterflies too. Twiddle factors are different
// for the two lanes; keep the same scalar multiplication/addition order.
static void fft_row2(Complex*a,int inv){
 for(int i=0;i<N;i++){int j=rev[i];if(i<j){Complex t=a[i];a[i]=a[j];a[j]=t;}}
 for(int n=2;n<=N;n*=2){int half=n/2,step=N/n;
  for(int i=0;i<N;i+=n){
   if(half==1){Complex u=a[i],v=a[i+1];float r=cr[0],im=inv?-ci[0]:ci[0];float x=v.re*r-v.im*im,y=v.re*im+v.im*r;a[i]=(Complex){u.re+x,u.im+y};a[i+1]=(Complex){u.re-x,u.im-y};continue;}
   for(int j=0;j<half;j+=2){
    Complex *lo=a+i+j,*hi=lo+half;
    v128_t u=wasm_v128_load(lo),v=wasm_v128_load(hi);
    float r0=cr[j*step],r1=cr[(j+1)*step],i0=inv?-ci[j*step]:ci[j*step],i1=inv?-ci[(j+1)*step]:ci[(j+1)*step];
    v128_t swap=wasm_i32x4_shuffle(v,v,1,0,3,2);
    v128_t re=wasm_f32x4_mul(v,wasm_f32x4_make(r0,r0,r1,r1));
    v128_t cross=wasm_f32x4_mul(swap,wasm_f32x4_make(-i0,i0,-i1,i1));
    v128_t z=wasm_f32x4_add(re,cross);
    wasm_v128_store(lo,wasm_f32x4_add(u,z));wasm_v128_store(hi,wasm_f32x4_sub(u,z));
   }
  }
 }
}
static void fft_columns2(Complex*a,int inv){
#ifdef NUVELL_CONTIG_FFT
 // Each column is independent. Visit contiguous column pairs within
 // each butterfly, preserving stage order and per-lane arithmetic.
 for(int i=0;i<N;i++){int j=rev[i];if(i<j){
  for(int x=0;x<N;x+=2){v128_t u=wasm_v128_load(a+i*N+x),v=wasm_v128_load(a+j*N+x);wasm_v128_store(a+i*N+x,v);wasm_v128_store(a+j*N+x,u);}
 }}
 for(int n=2;n<=N;n*=2){int half=n/2,step=N/n;
  for(int i=0;i<N;i+=n)for(int j=0;j<half;j++){
   float r=cr[j*step],im=inv?-ci[j*step]:ci[j*step];
   v128_t rr=wasm_f32x4_splat(r),ii=wasm_f32x4_make(-im,im,-im,im);
   for(int x=0;x<N;x+=2){
    Complex *lo=a+(i+j)*N+x,*hi=a+(i+j+half)*N+x;
    v128_t u=wasm_v128_load(lo),v=wasm_v128_load(hi);
    v128_t swap=wasm_i32x4_shuffle(v,v,1,0,3,2);
    v128_t z=wasm_f32x4_add(wasm_f32x4_mul(v,rr),wasm_f32x4_mul(swap,ii));
    wasm_v128_store(lo,wasm_f32x4_add(u,z));wasm_v128_store(hi,wasm_f32x4_sub(u,z));
   }
  }
 }
#else
 for(int x=0;x<N;x+=2){
  for(int i=0;i<N;i++){int j=rev[i];if(i<j){
   v128_t u=wasm_v128_load(a+i*N+x),v=wasm_v128_load(a+j*N+x);
   wasm_v128_store(a+i*N+x,v);wasm_v128_store(a+j*N+x,u);
  }}
  for(int n=2;n<=N;n*=2){int half=n/2,step=N/n;
   for(int i=0;i<N;i+=n)for(int j=0;j<half;j++){
    Complex *lo=a+(i+j)*N+x,*hi=a+(i+j+half)*N+x;
    v128_t u=wasm_v128_load(lo),v=wasm_v128_load(hi);
    float r=cr[j*step],im=inv?-ci[j*step]:ci[j*step];
    v128_t swap=wasm_i32x4_shuffle(v,v,1,0,3,2);
    v128_t re=wasm_f32x4_mul(v,wasm_f32x4_splat(r));
    v128_t cross=wasm_f32x4_mul(swap,wasm_f32x4_make(-im,im,-im,im));
    v128_t z=wasm_f32x4_add(re,cross);
    wasm_v128_store(lo,wasm_f32x4_add(u,z));wasm_v128_store(hi,wasm_f32x4_sub(u,z));
   }
  }
 }
#endif
}
#endif
static void fft2(Complex*a,int inv){
 #ifdef __wasm_simd128__
 for(int y=0;y<N;y++)fft_row2(a+y*N,inv);
 fft_columns2(a,inv);
#else
 for(int y=0;y<N;y++)fft1(a+y*N,1,inv);
 for(int x=0;x<N;x++)fft1(a+x,N,inv);
#endif
}
EXPORT("prepare_ref") void prepare_ref(void){
 if(!ready)init();
 for(int c=0;c<3;c++){
  for(int i=0;i<NN;i++)ref[c][i]=(Complex){0,0};
  for(int y=0;y<104;y++)for(int x=0;x<104;x++)ref[c][y*N+x].re=refRGB[(y*104+x)*3+c];
  fft2(ref[c],0);
 }
 for(int i=0;i<105*105;i++){sq[i]=0;for(int c=0;c<3;c++)sums[c][i]=0;}
 for(int y=1;y<=104;y++)for(int x=1;x<=104;x++){
  int k=y*105+x,src=((y-1)*104+x-1)*3;double ss=0;
  for(int c=0;c<3;c++){double v=refRGB[src+c];ss+=v*v;sums[c][k]=v+sums[c][k-1]+sums[c][k-105]-sums[c][k-106];}
  sq[k]=ss+sq[k-1]+sq[k-105]-sq[k-106];
 }
}
EXPORT("prepare_tpl") int prepare_tpl(int slot,int w,int h){
 if(slot<0||slot>=SLOTS||w<1||h<1||w>104||h>104)return 0;if(!ready)init();tw[slot]=w;th[slot]=h;tvar[slot]=0;
 for(int c=0;c<3;c++){
  double s=0,ss=0;for(int i=0;i<NN;i++)tpl[slot][c][i]=(Complex){0,0};
  for(int y=0;y<h;y++)for(int x=0;x<w;x++){double v=tplRGB[(y*w+x)*3+c];tpl[slot][c][y*N+x].re=(float)v;s+=v;ss+=v*v;}
  ts[slot][c]=s;tvar[slot]+=ss-s*s/(w*h);fft2(tpl[slot][c],0);
 }return 1;
}
static double rect(double*a,int x,int y,int w,int h){int p=y*105+x,q=(y+h)*105+x;return a[q+w]-a[q]-a[p+w]+a[p];}
static float out[104*104];
EXPORT("out_ptr") float*out_ptr(void){return out;}
EXPORT("match") int match(int slot){
 if(slot<0||slot>=SLOTS)return 0;int w=tw[slot],h=th[slot];if(w<1||h<1)return 0;
 for(int i=0;i<NN;i++){float r=0,im=0;for(int c=0;c<3;c++){Complex a=ref[c][i],b=tpl[slot][c][i];r+=a.re*b.re+a.im*b.im;im+=a.im*b.re-a.re*b.im;}work[i]=(Complex){r,im};}
 fft2(work,1);int width=105-w,height=105-h,n=w*h;
 for(int y=0;y<height;y++)for(int x=0;x<width;x++){
  double dot=work[y*N+x].re/NN,rv=rect(sq,x,y,w,h),num=dot;
  for(int c=0;c<3;c++){double s=rect(sums[c],x,y,w,h);rv-=s*s/n;num-=s*ts[slot][c]/n;}
  double den=__builtin_sqrt((rv>0?rv:0)*(tvar[slot]>0?tvar[slot]:0));double v=tvar[slot]<1e-9?1:den>1e-9?num/den:0;
  if(v>1)v=1;if(v< -1)v=-1;out[y*width+x]=(float)v;
 }return width*height;
}

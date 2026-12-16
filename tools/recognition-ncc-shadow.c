/* Shadow-only FFT normalized RGB correlation, 128x128 padded.
 * 104x104 reference, per-channel means, valid translations only.
 * Never used by recognition-worker or registration. */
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
static void fft2(Complex*a,int inv){for(int y=0;y<N;y++)fft1(a+y*N,1,inv);for(int x=0;x<N;x++)fft1(a+x,N,inv);}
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

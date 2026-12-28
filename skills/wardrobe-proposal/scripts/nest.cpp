// guillotine nesting with random restarts. in: W H secs seed n ; lines: id L Wd rot
#include <bits/stdc++.h>
using namespace std; struct Pt{int id,l,w,r;}; struct R{int x,y,w,h;}; struct Pl{int id,x,y,w,h;};
mt19937 g; double U(){return uniform_real_distribution<>(0,1)(g);}
int main(){int W,H,seed,n;double secs;cin>>W>>H>>secs>>seed>>n;g.seed(seed);vector<Pt>P(n);for(auto&p:P)cin>>p.id>>p.l>>p.w>>p.r;
 const int K=4;int BW=W+K,BH=H+K;double best=1e18;vector<vector<Pl>>B;vector<double>key(n),bk;auto t0=chrono::steady_clock::now();long it=0;vector<int>o(n);int bsp=0,bsc=0,bol=0;
 vector<double>prio(n,1);
 while(chrono::duration<double>(chrono::steady_clock::now()-t0).count()<secs){it++;int sc=g()%4,sp=g()%4,ol=g()%3;
  if(best<1e17&&U()<.75){sc=bsc;sp=bsp;ol=bol;key=bk;int m=1+g()%max(2,n/12);for(int i=0;i<m;i++){int a=g()%n;if(U()<.5)key[a]=key[g()%n]+(U()-.5)*1e-3;else key[a]*=.7+.6*U();}}
  else{double nz=U()*.35;int kk=g()%3;for(int i=0;i<n;i++){double a=kk==0?(double)P[i].l*P[i].w:kk==1?max(P[i].l,P[i].w)*1000.+min(P[i].l,P[i].w):P[i].w*1500.+P[i].l;key[i]=a*(1-nz/2+nz*U());}}
  iota(o.begin(),o.end(),0);sort(o.begin(),o.end(),[&](int a,int b){return key[a]>key[b];});
  vector<vector<R>>F;vector<vector<Pl>>S;vector<double>used;
  for(int i:o){auto&p=P[i];double bs=1e18;int bb=-1,bf=-1,bw=0,bh=0;
   for(int b=0;b<(int)F.size();b++){for(int f=0;f<(int)F[b].size();f++){R&r=F[b][f];for(int q=0;q<=p.r;q++){int w=(q?p.w:p.l)+K,h=(q?p.l:p.w)+K;if(w>r.w||h>r.h)continue;double a=r.w-w,c=r.h-h,s=sc==0?min(a,c):sc==1?(double)r.w*r.h-(double)w*h:sc==2?max(a,c):min(a,c)*3+((double)r.w*r.h-(double)w*h)/1000;if(a==0||c==0)s-=500;if(s<bs){bs=s;bb=b;bf=f;bw=w;bh=h;}}}
     if(ol==0&&bb>=0)break;}
   if(bb<0){F.push_back({{0,0,BW,BH}});S.push_back({});used.push_back(0);bb=F.size()-1;bf=0;bool ok=false;for(int q=0;q<=p.r&&!ok;q++){int w=(q?p.w:p.l)+K,h=(q?p.l:p.w)+K;if(w<=BW&&h<=BH){bw=w;bh=h;ok=true;if(p.r&&q==0&&U()<.3){int w2=p.w+K,h2=p.l+K;if(w2<=BW&&h2<=BH){bw=w2;bh=h2;}}}}if(!ok){cerr<<"nofit "<<p.id<<"\n";return 1;}}
   R r=F[bb][bf];F[bb].erase(F[bb].begin()+bf);S[bb].push_back({p.id,r.x,r.y,bw-K,bh-K});used[bb]+=(double)bw*bh;int a=r.w-bw,c=r.h-bh;
   bool hz=sp==0?a<c:sp==1?a>=c:sp==2?(double)a*bh<(double)c*bw:(double)a*bh>=(double)c*bw; // hz: full-width strip above
   R r1,r2;if(hz){r1={r.x+bw,r.y,a,bh};r2={r.x,r.y+bh,r.w,c};}else{r1={r.x+bw,r.y,a,r.h};r2={r.x,r.y+bh,bw,c};}
   if(r1.w>40&&r1.h>40)F[bb].push_back(r1);if(r2.w>40&&r2.h>40)F[bb].push_back(r2);}
  double m=1e18,sq=0;for(double u:used){m=min(m,u);sq+=u*u;}double A=(double)BW*BH;double c=S.size()+.6*m/A-.3*sq/(A*A*S.size());
  if(c<=best){best=c;B=S;bk=key;bsc=sc;bsp=sp;bol=ol;}}
 cerr<<"it "<<it<<" sheets "<<B.size()<<"\n";sort(B.begin(),B.end(),[](auto&a,auto&b){double x=0,y=0;for(auto&p:a)x+=(double)p.w*p.h;for(auto&p:b)y+=(double)p.w*p.h;return x>y;});
 cout<<B.size()<<"\n";for(auto&s:B){cout<<s.size()<<"\n";for(auto&p:s)cout<<p.id<<" "<<p.x<<" "<<p.y<<" "<<p.w<<" "<<p.h<<"\n";}}

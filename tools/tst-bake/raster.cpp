// Triangle soup -> up-facing surface samples / wall cells. Used by bake.py.
//   raster surf  tri.bin out.bin nx nz x0 z0 cell
//   raster wall  tri.bin out.bin nx nz x0 z0 cell ground.f32 lo hi
// tri.bin: float32 x9 per triangle, raw frame (x = E-835625, z = 817700-N).
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <utility>
#include <vector>
using namespace std;

int main(int argc, char** v) {
  if (argc < 9) return 2;
  const bool wall = !strcmp(v[1], "wall");
  FILE* f = fopen(v[2], "rb");
  if (!f) return 3;
  fseek(f, 0, SEEK_END);
  const long n = ftell(f) / 36;
  rewind(f);
  vector<float> T(n * 9);
  if ((long)fread(T.data(), 36, n, f) != n) return 4;
  fclose(f);
  const int nx = atoi(v[4]), nz = atoi(v[5]);
  const double x0 = atof(v[6]), z0 = atof(v[7]), C = atof(v[8]);

  if (wall) {
    vector<float> G((size_t)nx * nz);
    f = fopen(v[9], "rb");
    if (!f || fread(G.data(), 4, G.size(), f) != G.size()) return 5;
    fclose(f);
    const double lo = atof(v[10]), hi = atof(v[11]);
    vector<uint8_t> W(G.size(), 0);
    for (long i = 0; i < n; i++) {
      const float* t = &T[i * 9];
      const double ux = t[3]-t[0], uy = t[4]-t[1], uz = t[5]-t[2];
      const double wx = t[6]-t[0], wy = t[7]-t[1], wz = t[8]-t[2];
      const double a = uy*wz-uz*wy, b = uz*wx-ux*wz, c = ux*wy-uy*wx;
      const double L = sqrt(a*a+b*b+c*c);
      if (L < 1e-9 || fabs(b) / L > 0.6) continue;
      const double cx = (t[0]+t[3]+t[6])/3, cz = (t[2]+t[5]+t[8])/3;
      const int gi = (int)floor((cx-x0)/C), gj = (int)floor((cz-z0)/C);
      if (gi < 0 || gj < 0 || gi >= nx || gj >= nz) continue;
      // Dense barycentric sampling at half-cell spacing: simple, and
      // thin walls cannot slip between samples.
      const double m = max({sqrt(ux*ux+uy*uy+uz*uz), sqrt(wx*wx+wy*wy+wz*wz),
        sqrt(pow(t[6]-t[3],2)+pow(t[7]-t[4],2)+pow(t[8]-t[5],2))});
      const int k = max(1, (int)ceil(m / (C * 0.4)));
      for (int p = 0; p <= k; p++) for (int q = 0; q <= k - p; q++) {
        const double s = (double)p/k, r = (double)q/k;
        const double x = t[0]+ux*s+wx*r, y = t[1]+uy*s+wy*r, z = t[2]+uz*s+wz*r;
        const int ix = (int)floor((x-x0)/C), iz = (int)floor((z-z0)/C);
        if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        const double d = y - G[(size_t)iz*nx+ix];
        if (d > lo && d < hi) W[(size_t)iz*nx+ix] = 1;
      }
    }
    f = fopen(v[3], "wb");
    fwrite(W.data(), 1, W.size(), f);
    fclose(f);
    return 0;
  }

  vector<pair<int, float>> S;
  for (long i = 0; i < n; i++) {
    const float* t = &T[i * 9];
    const double ux = t[3]-t[0], uy = t[4]-t[1], uz = t[5]-t[2];
    const double wx = t[6]-t[0], wy = t[7]-t[1], wz = t[8]-t[2];
    const double a = uy*wz-uz*wy, b = uz*wx-ux*wz, c = ux*wy-uy*wx;
    const double L = sqrt(a*a+b*b+c*c);
    if (L < 1e-9 || fabs(b) / L < 0.6) continue;
    const double ax = (t[0]-x0)/C, az = (t[2]-z0)/C, bx = (t[3]-x0)/C,
      bz = (t[5]-z0)/C, cx = (t[6]-x0)/C, cz = (t[8]-z0)/C;
    const double D = (bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
    if (fabs(D) < 1e-12) continue;
    const int i0 = max(0, (int)floor(min({ax,bx,cx})-.5)), i1 = min(nx-1, (int)ceil(max({ax,bx,cx})-.5));
    const int j0 = max(0, (int)floor(min({az,bz,cz})-.5)), j1 = min(nz-1, (int)ceil(max({az,bz,cz})-.5));
    for (int j = j0; j <= j1; j++) for (int k = i0; k <= i1; k++) {
      const double px = k+.5, pz = j+.5;
      const double l1 = ((bz-cz)*(px-cx)+(cx-bx)*(pz-cz))/D, l2 = ((cz-az)*(px-cx)+(ax-cx)*(pz-cz))/D, l3 = 1-l1-l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      S.push_back({j*nx+k, (float)(l1*t[1]+l2*t[4]+l3*t[7])});
    }
  }
  sort(S.begin(), S.end());
  S.erase(unique(S.begin(), S.end(), [](const pair<int,float>& p, const pair<int,float>& q) {
    return p.first == q.first && fabs(p.second - q.second) < 0.05; }), S.end());
  f = fopen(v[3], "wb");
  for (auto& s : S) { int32_t a = s.first; fwrite(&a, 4, 1, f); fwrite(&s.second, 4, 1, f); }
  fclose(f);
  return 0;
}

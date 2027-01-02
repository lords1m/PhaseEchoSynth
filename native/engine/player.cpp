#include "player.h"
#include <algorithm>
#include <cstring>
#include <emmintrin.h>

namespace pes {
static constexpr int STR = 128;
static int gridOf(double x) { return (int) (jsRound(x / SUB) * SUB); }
static double grid(double x) { return jsRound(x / SUB) * SUB; }
static const double* harmonic() { static const struct R { double r[H + 1]; R() { for (int h = 0; h <= H; h++) r[h] = h; } } R; return R.r; }
static double sq(double x) { return x * x; }

Player::Player(double sr, Kernel& k, Fx* fx, EventSink* ev, int lead)
  : sr_(sr), K_(k), fx_(fx), ev_(ev), fast_(lead ? lead : gridOf(sr * .01)), slow_(lead ? lead : gridOf(sr * .03)), look_(lead ? lead : gridOf(sr * .15)), calmStep_(lead ? 0 : 64), rings_(RINGS) {
  ring_ = {rings_.data(), rings_.data() + RINGS};
  for (int n = 0; n < RINGS; n++) {
    Ring& r = ring_[n];
    r.n = n;
    for (double& x : r.zr) x = 1;
    r.R = harmonic();
    r.m.g = M_.g;
    r.e0.resize(J + 2); r.e1.resize(J + 2);
    r.path.resize((size_t) look_ / STR + 6);
    r.sa = Zeroed<float>((size_t) W * ROWS * 2); r.sb = Zeroed<float>((size_t) W * ROWS * 2);
  }
  for (auto& t : tables_) t.d = Zeroed<float>((size_t) H * 2 * ROWS * 2);
  W_.g = wg_;
  idle_.g = M_.g;
}
Player::~Player() { K_.cancel(); }
int Player::groups(double* u) const {
  if (!(P_.num > 1 && P_.gap != 0)) return 0;
  const int n = (int) P_.num;
  for (int j = 0; j < n; j++) u[j] = (j - (n - 1) / 2.) * P_.gap;
  return n;
}
void Player::set(const Values& v) {
  if (v.forget != P_.forget) stale();
  P_ = v;
}
void Player::send(Event::Type t, int ring, int id, double at) { if (!ev_) return; Event e{}; e.type = t; e.ring = ring; e.id = id; e.at = at; ev_->event(e); }
void Player::sendJob(const JobSpec& s, bool mute) {
  if (!ev_) return;
  Event e{};
  e.type = Event::job; e.ring = s.ring; e.id = s.id; e.q = s.q; e.A = s.A; e.k = s.k; e.keep = s.keep; e.raw = s.raw; e.sig = s.sig; e.gam = s.gam; e.dif = s.dif; e.sine = s.sine; e.mute = mute; e.nu = s.nu;
  for (int i = 0; i < 5; i++) e.u[i] = s.u[i];
  e.at = (double) now_;
  ev_->event(e);
}

/* ---- tables ---- */
Player::Key Player::key(double A, int k) const {
  Key o;
  o.any = true;
  const double f = P_.form ? P_.form->id : 0;
  if (M_.cloud) { o.v[0] = 1; o.v[1] = A; o.v[2] = k; o.v[3] = f; return o; }
  const double v[] = {2, A, (double) k, P_.temp, P_.lor, P_.forget, f, P_.num > 1 && P_.gap != 0 ? P_.num : 0, P_.num > 1 ? P_.gap : 0};
  std::copy(std::begin(v), std::end(v), o.v);
  return o;
}
Player::Table* Player::cached(const Key& k) { for (auto& t : tables_) if (t.used && t.cached && t.key == k) return &t; return nullptr; }
Player::Table* Player::table() {
  for (int pass = 0; pass < 2; pass++) {
    for (auto& t : tables_) if (!t.used && (!t.job || t.job->complete() || t.job->serial.load(std::memory_order_acquire) != t.serial)) {
      t.used = true; t.cached = false; t.rows = 0; t.key = Key(); t.id = ++ids_; t.job = nullptr; t.seen = 0;
      return &t;
    }
    Table* old = nullptr; // no free table: the oldest stored one goes away
    for (auto& t : tables_) if (t.used && t.cached && (!old || t.order < old->order)) old = &t;
    if (old) { old->cached = false; drop(old); }
  }
  return nullptr;
}
void Player::drop(Table* t) {
  if (!t || t->cached) return;
  for (auto& r : ring_) if ((r.tab.on && r.tab.T == t) || (r.next.on && r.next.T == t)) return;
  t->used = false;
  send(Event::gone, 0, t->id, (double) now_);
}
void Player::cache(Table* t) {
  if (!t->key.any || cached(t->key)) return;
  t->cached = true;
  t->order = ++stamp_;
  int n = 0;
  Table* old = nullptr;
  for (auto& x : tables_) if (x.used && x.cached) { n++; if (!old || x.order < old->order) old = &x; }
  if (n > (M_.use[T_FORCE] || P_.echo != 0 || M_.use[P_ECHO] ? 18 : 14)) { old->cached = false; drop(old); }
}
// rows that the player can read. Missing parts are calculated now
int Player::rows(Table* t, int want) {
  if (t->rows > J || !t->job) return t->rows;
  if (t->job->serial.load(std::memory_order_acquire) != t->serial) return t->rows = J + 1; // another job has this place now: this one was complete
  want = std::min(want, J + 1);
  if (t->rows < want) t->rows = K_.need(t->job, want, wait_);
  return t->rows;
}
// the picture gets the job of a table one time. sent: the job goes to the kernel also
void Player::showTable(const JobSpec& s, Table* t, bool sent) {
  const uint32_t now = picture_.load(std::memory_order_relaxed);
  if (t->seen != now || sent) sendJob(s, t->seen == now);
  t->seen = now;
}
bool Player::submit(Ring& r, const JobSpec& s, Table* t, bool state, bool show) {
  Job* j = K_.fresh(wait_);
  if (!j) return false;
  j->s = s;
  j->dep = r.last; j->depSerial = r.lastSerial;
  if (j->dep && (j->dep == j || j->dep->serial.load(std::memory_order_acquire) != j->depSerial)) j->dep = nullptr;
  j->in = r.used && s.keep > 0 ? r.state() : nullptr;
  j->out = state ? r.other() : nullptr;
  j->tab = t ? t->d.data() : nullptr;
  // a table alone does not touch the state of the ring and waits for nobody
  if (!state) j->dep = nullptr;
  K_.submit(j);
  if (state) { r.swapped = !r.swapped; r.usedBefore = r.used; r.used = true; r.last = j; r.lastSerial = j->serial.load(std::memory_order_relaxed); }
  if (t) { t->job = j; t->serial = j->serial.load(std::memory_order_relaxed); }
  if (show) sendJob(s, !t);
  return true;
}

/* ---- pitch and partials ---- */
static void wheel(double* wr, double* wi, double* br, double* bi, const double* R, double w) {
  if (R == harmonic()) { // harmonic partials need one rotation only
    const double c = std::cos(w), s = -std::sin(w), C = std::cos(w * SUB), S = -std::sin(w * SUB);
    double a = 1, b = 0, p = 1, q = 0;
    for (int h = 1; h <= H; h++) { const double x = a * c - b * s; b = a * s + b * c; a = x; const double y = p * C - q * S; q = p * S + q * C; p = y; wr[h] = a; wi[h] = b; br[h] = p; bi[h] = q; }
  } else for (int h = 1; h <= H; h++) { const double a = w * R[h]; wr[h] = std::cos(a); wi[h] = -std::sin(a); br[h] = std::cos(a * SUB); bi[h] = -std::sin(a * SUB); }
}
void Player::turn(Ring& r) {
  r.tf = r.f * r.pb;
  r.tp = P_.part ? P_.part->id : 0;
  if (P_.part) { std::memcpy(r.Rm, P_.part->r, sizeof r.Rm); r.R = r.Rm; } else r.R = harmonic();
  wheel(r.wr, r.wi, r.br, r.bi, r.R, TAU * r.tf / sr_);
}
// the same with modulated pitch f and partial shift a (−1: not modulated)
void Player::spin(Ring& r, double f, double a) {
  r.tf = f; r.sh = a; r.tp = -1;
  if (a >= 0) { ratiosOf(P_.body, a, r.Rm); r.R = r.Rm; }
  else if (P_.part) { std::memcpy(r.Rm, P_.part->r, sizeof r.Rm); r.R = r.Rm; }
  else r.R = harmonic();
  wheel(r.wr, r.wi, r.br, r.bi, r.R, TAU * f / sr_);
}
static double cap1(double x) { return x < -1 ? -1 : x > 1 ? 1 : x; }
static void setMpe(NoteMod& m, double bend, double press, double timb) { m.press = press > 0 ? press : 0; m.timb = cap1(2 * timb - 1); m.bend = cap1(bend / 12); }
static double loud(double press) { return press < 0 ? 1 : .45 + 1.1 * press; }
// note expression (MPE)
void Player::express(Ring& r) {
  double b = r.bend, p = r.press, t = r.timb;
  if (!r.live) {
    const double at = ((double) now_ - r.x0) / r.xs;
    while (r.xi + 4 < r.nx && r.x[r.xi + 4] <= at) r.xi += 4;
    b = r.x[r.xi + 1]; p = r.x[r.xi + 2]; t = r.x[r.xi + 3];
  }
  const double g = loud(p), k = (.5 - t) * .09, pb = std::pow(2, b / 12);
  if (std::fabs(pb - r.pb) > 2e-4 || (b == 0 && r.pb != 1)) r.pb = pb;
  r.gain += (g - r.gain) * .25;
  r.tilt += (std::fmax(-.01, k) - r.tilt) * .25;
  setMpe(r.m, b, p, t);
}

/* ---- orders ---- */
// values of the controls at the time of a kick. The envelopes and LFOs have the value directly before the kick, the note properties are those of the new note.
// When the drift rate or the hold strength is modulated, the position goes on the path that is calculated here
const Player::Look& Player::look(Ring& r, const Order& p, double at) {
  const double len = std::fmax(SUB, at - (double) now_);
  const bool path = r.on && (M_.use[P_FLOW] || M_.use[P_HALT]) && len <= look_ + STR;
  const double st = path || M_.fm ? STR : len;
  double* const g = W_.g;
  W_ = r.m;
  W_.g = g;
  for (int i = 0; i < 3; i++) g[i] = M_.g[i];
  double s = r.s, al = r.al;
  int i = 0;
  if (path) r.path[0] = (float) s;
  for (double t = 0; t < len; t += st) {
    const double dt = std::fmin(st, len - t) / sr_;
    M_.calc(W_); M_.ease(W_, dt);
    if (path) {
      const double f = M_.use[P_FLOW] ? M_.val(W_, P_FLOW) : P_.flow, h = r.held && f > 0 && s > brk(r) ? M_.use[P_HALT] ? M_.val(W_, P_HALT) : P_.halt : 0;
      al += (f * (1 - h) - al) * std::fmin(1, dt / .02);
      s = clampTo(s + al * dt, -MEM, MEM);
      r.path[(size_t) ++i] = (float) s;
    }
    M_.tick(g, M_.cur == &r.m ? &W_ : M_.cur, dt);
    M_.step(W_, dt);
  }
  M_.calc(W_);
  std::memcpy(W_.y, W_.d, sizeof W_.y);
  L_.dif = M_.use[P_FORGET] ? M_.val(W_, P_FORGET) : P_.forget;
  L_.path = path;
  L_.q = (int) jsRound(s / D);
  if (path) { const double e = L_.q * D - s; for (int j = 1; j <= i; j++) r.path[(size_t) j] = (float) (r.path[(size_t) j] + e * std::fmin(1, j * STR / len)); }
  M_.prop(W_, p.m);
  M_.calc(W_);
  std::memcpy(W_.y, W_.d, sizeof W_.y);
  L_.A = p.A;
  if (M_.use[T_FORCE]) {
    const double n = jsRound((W_.d[T_FORCE] + M_.bu[T_FORCE] - u0(target(T_FORCE).p, target(T_FORCE).p.def)) * RAS);
    if (n != 0) { const double u = std::log(p.A / TAU / .1) / std::log(100.); L_.A = TAU * .1 * std::pow(100, clampTo(u + n / RAS, 0., 1.)); }
  }
  L_.sig = (M_.use[P_TEMP] ? M_.val(W_, P_TEMP) : P_.temp) * TAU;
  L_.nu = groups(L_.u);
  if (M_.use[P_NUM] || M_.use[P_GAP]) {
    double n = M_.use[P_NUM] ? jsRound(M_.val(W_, P_NUM)) : P_.num, d = M_.use[P_GAP] ? M_.val(W_, P_GAP) : P_.gap;
    constexpr double lo = .05 * .05 * TAU;
    if (M_.use[P_NUM]) { if (d < lo) d = GAP0 * GAP0 * TAU; }
    else if (n < 2 && d >= lo) n = NUM0;
    L_.nu = n > 1 && d >= lo ? (int) n : 0;
    for (int j = 0; j < L_.nu; j++) L_.u[j] = (j - (n - 1) / 2) * d;
  }
  L_.ex = M_.use[P_ECHO] ? M_.val(W_, P_ECHO) : P_.echo;
  L_.et = M_.use[P_ETIME] ? M_.val(W_, P_ETIME) : P_.etime;
  L_.en = M_.use[P_EK] ? M_.val(W_, P_EK) : P_.ek;
  return L_;
}
// g(η) of a cloud for all rows, with recurrences
static void cloudOf(float* e, double sig, double gam, const double* u, int nu) {
  std::memset(e, 0, (J + 2) * sizeof(float));
  const int n = nu ? nu : 1;
  for (int k = 0; k < n; k++) { const double c = nu ? 2 * std::cos(u[k] * D) : 2; double a = 1, b = c / 2; for (int j = 0; j <= J + 1; j++) { e[j] = (float) (e[j] + a); const double x = c * b - a; a = b; b = x; } }
  const double s = sq(sig * D), z = std::exp(-s);
  double g = 1. / n, q = std::exp(-.5 * s - gam * D);
  for (int j = 0; j <= J + 1; j++) { e[j] = (float) (e[j] * g); g *= q; q *= z; if (g < 1e-20) g = 0; }
}
void Player::order(Ring& r, const Order& p, bool front) {
  if (r.np == PEND) { lost++; return; }
  int i = r.np;
  if (front) i = 0; else while (i > 0 && r.pend[i - 1].at > p.at) i--;
  for (int k = r.np; k > i; k--) r.pend[k] = r.pend[k - 1];
  r.pend[i] = p;
  r.np++;
}
void Player::hit(const Hit& m, double at, int sq) {
  Ring& r = ring_[m.ring];
  bool known = false;
  for (int i = 0; i < active_; i++) known = known || order_[i] == m.ring;
  if (!known) order_[active_++] = m.ring;
  if (m.f != 0 && !sq) r.f = m.f;
  Order p;
  p.A = m.a * TAU; p.k = m.k; p.fresh = m.fresh; p.f = m.f; p.hold = m.hold; p.sq = sq; p.skip = m.skip; p.song = m.song;
  p.x = m.x; p.nx = m.nx; p.xs = m.xs; p.live = m.live; p.bend = m.bend; p.press = m.press; p.timb = m.timb;
  p.m.a = m.a; p.m.v = m.v; p.m.k = m.k; p.m.f = m.f != 0 ? m.f : r.f; p.m.rn = m.rn >= 0 ? m.rn : count_++;
  if (m.live) { p.m.press = m.press > 0 ? m.press : 0; p.m.timb = cap1(2 * m.timb - 1); p.m.bend = cap1(m.bend / 12); }
  else if (m.x) { p.m.press = m.x[2] > 0 ? m.x[2] : 0; p.m.timb = cap1(2 * m.x[3] - 1); p.m.bend = cap1(m.x[1] / 12); }
  if (at < 0) {
    at = (double) now_ + slow_;
    if (fast_ != slow_ && (p.fresh || wipes(r, p)) && cached(key(M_.use[T_FORCE] ? look(r, p, (double) now_ + fast_).A : p.A, p.k))) at = (double) now_ + fast_;
    if (r.next.on && r.next.p.sq && r.next.at > at) { // a live kick comes before a step that is ordered already
      Kick& X = r.next;
      if (X.state) { // the state before this kick
        r.swapped = !r.swapped; r.used = r.usedBefore;
        send(Event::undo, r.n, 0, (double) now_);
      }
      X.on = false;
      drop(X.T);
      r.sum = X.sum0; r.fresh = X.fr0;
      const Order back = X.p;
      order(r, back, true);
    }
  }
  p.at = grid(at);
  order(r, p);
}
void Player::release(int n) { Ring& r = ring_[n]; r.held = 0; r.next.hold = false; for (int i = 0; i < r.np; i++) if (!r.pend[i].sq) r.pend[i].hold = false; }
void Player::releaseAt(int ring, double at) { if (nl_ < LATER) later_[nl_++] = {grid(at), ring, 0, 0, 0, 0}; else release(ring); }
void Player::expression(int ring, double at, double bend, double press, double timb) { if (nl_ < LATER - 64) later_[nl_++] = {grid(at), ring, 1, (float) bend, (float) press, (float) timb}; }
void Player::forget(int ring, double at) { at = grid(at); for (int i = 0; i < nl_; i++) if (later_[i].ring == ring && later_[i].at >= at) later_[i].ring = -1; }
void Player::dropExpression() {
  for (auto& r : ring_) {
    if (r.x) { r.live = true; r.x = nullptr; r.nx = 0; r.bend = 12 * std::log2(r.pb); r.press = -1; r.timb = .5; }
    for (Order* p : {&r.tab.p, &r.next.p}) { p->x = nullptr; p->nx = 0; }
    for (auto& p : r.pend) { p.x = nullptr; p.nx = 0; }
  }
}
void Player::reset() {
  panic();
  now_ = 0; calm_ = 0; lvl_ = 0; gl_ = P_.vol; active_ = 0; lost = 0;
  seq_.on = song_.on = false;
  for (int i = 0; i < 3; i++) M_.g[i] = 0;
  for (auto& r : ring_) {
    r.f = 110; r.e = r.hs = r.sum = r.xf = r.lfo = r.U = r.tf = r.sg = r.x0 = r.tilt = r.bend = 0;
    r.al = r.A = r.xs = r.pb = r.gain = 1; r.sh = -1; r.tp = -1; r.press = -1; r.timb = .5; r.xi = r.nx = 0; r.x = nullptr; r.live = false; r.R = harmonic();
    std::memset(r.dr, 0, sizeof r.dr); std::memset(r.di, 0, sizeof r.di);
    r.m = NoteMod(); r.m.g = M_.g;
  }
  if (fx_) fx_->reset();
}
void Player::panic() {
  for (auto& r : ring_) {
    r.np = 0;
    Table *a = r.tab.on ? r.tab.T : nullptr, *b = r.next.on ? r.next.T : nullptr;
    r.tab.on = r.next.on = false;
    drop(a); drop(b);
    r.held = r.ep = 0; r.eh = 0; r.hasLazy = false; r.on = false; r.s = 0; r.fresh = true;
    for (int h = 0; h <= H; h++) { r.zr[h] = 1; r.zi[h] = r.cr[h] = r.ci[h] = 0; }
    M_.reset(r.m);
  }
  nl_ = 0; M_.cur = nullptr; count_ = 0; env_ = slow_env_ = 0;
  if (fx_) fx_->clear();
  send(Event::panic, 0, 0, (double) now_);
}
// order a kick from the kernel; until then, s goes exactly to a row
void Player::ask(Ring& r, const Order& p) {
  const bool ec = p.ec; // echo kick: it keeps the state. It does not come when the state is lost or a new note comes at the same time. A new note cancels the echo kick of the old one
  if (ec) { if (!r.tab.on || std::fabs(r.s) >= MEM || (r.np && r.pend[0].at - p.at < slow_)) { r.ep = 0; return; } }
  else { int n = 0; for (int i = 0; i < r.np; i++) if (!r.pend[i].ec) { if (n != i) r.pend[n] = r.pend[i]; n++; } r.np = n; r.ep = 0; }
  const double left = std::fmax(SUB, p.at - (double) now_);
  const bool wipe = !ec && wipes(r, p), fr0 = r.fresh;
  const double sum0 = r.sum;
  const Look* X = M_.on ? &look(r, p, p.at) : nullptr;
  const int q = X && X->path ? X->q : (int) jsRound((r.s + r.al * left / sr_) / D);
  const double len = std::abs(q) * D;
  if (ec && (len < .02 || len >= MEM)) { r.ep = 0; return; }
  constexpr double J1 = 1.8412; // maximum of the Bessel function J1
  const double A = ec ? std::fmin(10 * TAU, p.plan.x * J1 * p.k / len) : X ? X->A : p.A, dif = X ? X->dif : P_.forget;
  const int fid = P_.form ? P_.form->id : 0;
  Kick K;
  K.sig = ec ? r.tab.sig : X ? X->sig : P_.temp * TAU;
  K.gam = ec ? r.tab.gam : P_.lor * TAU;
  K.raw = X && M_.cloud && wipe;
  if (ec) { K.nu = r.tab.nu; std::copy(r.tab.u, r.tab.u + 5, K.u); } else if (X) { K.nu = X->nu; std::copy(X->u, X->u + 5, K.u); } else K.nu = groups(K.u);
  K.keep = wipe ? 0 : 1;
  Key id0;
  if (wipe) id0 = key(A, p.k);
  else if (ec && p.plan.key.any) { id0 = p.plan.key; id0.v[13] = q; id0.v[14] = A; id0.v[15] = p.k; id0.v[16] = dif; id0.v[17] = fid; }
  Table* hitc = id0.any ? cached(id0) : nullptr;
  if (hitc) hitc->order = ++stamp_;
  else if (ec && id0.any) for (auto& o : ring_) for (const Kick* Y : {&o.next, &o.tab}) if (Y->on && Y->T->key == id0) hitc = Y->T; // notes of a chord share the table that the kernel calculates now
  Table* T = hitc ? hitc : table();
  if (!T) { lost++; return; }
  if (!hitc) T->key = id0;
  if (wipe) { r.fresh = false; r.sum = 0; }
  r.sum = r.sum * (K.keep > 0 ? 1 : 0) + A / p.k;
  K.on = true; K.T = T; K.at = p.at; K.q = q; K.s0 = r.s; K.t0 = (double) now_; K.A = A; K.k = p.k; K.wipe = wipe; K.f = p.f; K.hold = p.hold; K.p = p; K.sum0 = sum0; K.fr0 = fr0; K.dif = dif; K.path = X && X->path; K.ec = ec;
  if (!ec) {
    const double x = X ? X->ex : P_.echo;
    if (x > .005) {
      K.plan.on = true; K.plan.x = x; K.plan.n = (int) jsRound(X ? X->en : P_.ek); K.plan.t = X ? X->et : P_.etime; K.plan.k = p.k;
      if (wipe) { const double v[] = {3, A, (double) p.k, K.sig, K.gam, dif, (double) fid, (double) K.nu, K.u[0], K.u[1], K.u[2], K.u[3], K.u[4]}; K.plan.key.any = true; std::copy(std::begin(v), std::end(v), K.plan.key.v); for (int i = K.nu; i < 5; i++) K.plan.key.v[8 + i] = 0; }
    }
    if (X) { K.ky = true; std::memcpy(ky_[r.n], W_.y, sizeof W_.y); ky_[r.n][T_FORCE] = std::log(A / TAU / .1) / std::log(100.) - M_.bu[T_FORCE]; } // for the picture: what this kick takes
  }
  if (K.raw) { K.env = r.tab.on && r.tab.env == r.e0.data() ? r.e1.data() : r.e0.data(); cloudOf(K.env, K.sig, K.gam, K.u, K.nu); }
  JobSpec s;
  s.ring = r.n; s.id = T->id; s.q = q; s.A = A; s.k = p.k; s.keep = K.keep; s.raw = K.raw; s.sig = K.sig; s.gam = K.gam; s.dif = dif; s.nu = K.nu;
  std::copy(K.u, K.u + 5, s.u);
  s.sine = !P_.form;
  if (P_.form) std::memcpy(s.wave, P_.form->t, sizeof s.wave);
  bool ok = true;
  if (p.skip && !ec && wipe && !K.plan.on) { // the next note starts a new cloud: the state is necessary only if an echo kick comes
    r.lazy = s; r.hasLazy = true;
    if (!hitc) ok = submit(r, s, T, false, false);
    if (ok) showTable(s, T, false);
  } else if (hitc && p.skip) { if (!ec) { r.lazy = s; r.hasLazy = true; } showTable(s, T, false); }
  else {
    if (!wipe && r.hasLazy) submit(r, r.lazy, nullptr, true, true);
    r.hasLazy = false;
    ok = submit(r, s, hitc ? nullptr : T, true, false);
    if (ok) showTable(s, T, true);
    K.state = ok;
  }
  if (!ok) { lost++; T->used = hitc != nullptr; return; }
  r.next = K;
  if (!hitc) cache(T);
}

/* ---- sound ---- */
// all harmonics of one note for 16 samples
void Player::voice(Ring& r, double* L, double* R, int n, double s, double as, bool neg, double fo, double lim, double side, double pq, double br, double bi, double lp, double ld) {
  const float *E = r.tab.env, *tab = r.tab.T->d.data(), *G = P_.mask ? P_.mask->g : nullptr;
  const int ready = rows(r.tab.T, (int) (H * as) + 4), last = std::min(ready, J + 1) - 2; // i + 2 < ready
  const double x0 = r.xf, p2 = pq * pq, fq = fo != 0 ? std::exp(-fo * std::fabs(s) * s * s / 3) : 1, fq2 = fq * fq;
  const bool xf = x0 > .02, grab = x0 == .8;
  double pw = 1, pf = pq, cb = 1, sb = 0, fw = 1, ff = fq;
  struct alignas(16) Lane { double cr[4], ci[4], er[4], ei[4], wr[4], wi[4], cb[4], sb[4], zr[4], zi[4]; int h[4]; } v;
  alignas(16) __m128d sl[SUB], sr[SUB];
  for (int k = 0; k < n; k++) sl[k] = sr[k] = _mm_setzero_pd();
  int m = 0;
  const auto flush = [&] {
    for (int a = m; a < 4; a++) { v.cr[a] = v.ci[a] = v.er[a] = v.ei[a] = v.cb[a] = v.sb[a] = v.zr[a] = v.zi[a] = v.wr[a] = v.wi[a] = 0; v.h[a] = 0; }
    for (int a = 0; a < 4; a += 2) {
      if (a >= m) break;
      __m128d cr = _mm_load_pd(v.cr + a), ci = _mm_load_pd(v.ci + a), pr = _mm_load_pd(v.zr + a), pi = _mm_load_pd(v.zi + a);
      const __m128d er = _mm_load_pd(v.er + a), ei = _mm_load_pd(v.ei + a), wr = _mm_load_pd(v.wr + a), wi = _mm_load_pd(v.wi + a), cb2 = _mm_load_pd(v.cb + a), sb2 = _mm_load_pd(v.sb + a);
      for (int k = 0; k < n; k++) {
        const __m128d x = _mm_sub_pd(_mm_mul_pd(cr, pr), _mm_mul_pd(ci, pi)), y = _mm_add_pd(_mm_mul_pd(cr, pi), _mm_mul_pd(ci, pr)), c = _mm_mul_pd(x, cb2), d = _mm_mul_pd(y, sb2);
        sl[k] = _mm_add_pd(sl[k], _mm_sub_pd(c, d)); sr[k] = _mm_add_pd(sr[k], _mm_add_pd(c, d));
        cr = _mm_add_pd(cr, er); ci = _mm_add_pd(ci, ei);
        const __m128d q = _mm_sub_pd(_mm_mul_pd(pr, wr), _mm_mul_pd(pi, wi));
        pi = _mm_add_pd(_mm_mul_pd(pr, wi), _mm_mul_pd(pi, wr)); pr = q;
      }
      _mm_store_pd(v.zr + a, pr); _mm_store_pd(v.zi + a, pi);
    }
    for (int a = 0; a < m; a++) { const double g = 1.5 - .5 * (v.zr[a] * v.zr[a] + v.zi[a] * v.zi[a]); r.zr[v.h[a]] = v.zr[a] * g; r.zi[v.h[a]] = v.zi[a] * g; }
    m = 0;
  };
  for (int h = 1; h <= H; h++) {
    const double t = cb * br - sb * bi;
    sb = cb * bi + sb * br; cb = t;
    pw *= pf; pf *= p2;
    fw *= ff; ff *= fq2;
    const double amp = lp;
    lp *= ld;
    double tr = 0, ti = 0;
    const double pos = h * as;
    const int i = (int) pos;
    if (r.tf * r.R[h] + h * side < lim && i < last) {
      const double u = pos - i;
      const float *p = tab + tabAt(h, neg) + (size_t) i * 2, *pm = i ? p - 2 : tab + tabAt(h, !neg) + 2;
      const double a0 = p[0], a1 = p[2], a2 = p[4], am = pm[0], b0 = p[1], b1 = p[3], b2 = p[5], bm = i ? pm[1] : -pm[1];
      tr = a0 + .5 * u * (a1 - am + u * (2 * am - 5 * a0 + 4 * a1 - a2 + u * (3 * (a0 - a1) + a2 - am)));
      ti = b0 + .5 * u * (b1 - bm + u * (2 * bm - 5 * b0 + 4 * b1 - b2 + u * (3 * (b0 - b1) + b2 - bm)));
      if (E) { const double a = E[i], b = E[i + 1], c = E[i + 2], d = E[i ? i - 1 : 1], e = a + .5 * u * (b - d + u * (2 * d - 5 * a + 4 * b - c + u * (3 * (a - b) + c - d))); tr *= e; ti *= e; }
      if (neg) ti = -ti;
      const double g = pw * amp * fw;
      tr *= g; ti *= g;
      if (G) { const double a = G[2 * h], b = G[2 * h + 1], q = tr * a - ti * b; ti = tr * b + ti * a; tr = q; }
    }
    if (xf) { if (grab) { r.dr[h] = r.cr[h] - tr; r.di[h] = r.ci[h] - ti; } tr += r.dr[h] * (x0 - .02); ti += r.di[h] * (x0 - .02); }
    const double cr = r.cr[h], ci = r.ci[h];
    r.cr[h] = tr; r.ci[h] = ti;
    if (n == SUB && std::fabs(cr) + std::fabs(ci) + std::fabs(tr) + std::fabs(ti) < 1e-6) { const double pr = r.zr[h], pi = r.zi[h], a = r.br[h], b = r.bi[h]; r.zr[h] = pr * a - pi * b; r.zi[h] = pr * b + pi * a; continue; }
    v.cr[m] = cr; v.ci[m] = ci; v.er[m] = (tr - cr) / n; v.ei[m] = (ti - ci) / n; v.wr[m] = r.wr[h]; v.wi[m] = r.wi[h]; v.cb[m] = cb; v.sb[m] = sb; v.zr[m] = r.zr[h]; v.zi[m] = r.zi[h]; v.h[m] = h;
    if (++m == 4) flush();
  }
  if (m) flush();
  for (int k = 0; k < n; k++) {
    alignas(16) double a[2], b[2];
    _mm_store_pd(a, sl[k]); _mm_store_pd(b, sr[k]);
    L[k] += a[0] + a[1]; R[k] += b[0] + b[1];
  }
}
// automatic level and limit
void Player::master(float* L, float* R, int len, bool lv) {
  const double at = 1 - std::exp(-1 / (sr_ * .004)), re = 1 - std::exp(-1 / (sr_ * .12)), lift = P_.lift, c = 2e-4 * 48000 / sr_;
  double g0 = P_.vol * .42, g = g0, sl = slow_env_, en = env_, l = lvl_;
  for (int i = 0; i < len; i++) {
    const double q = std::fmax(std::fabs(L[i]), std::fabs(R[i]));
    sl += (q - sl) * (q > sl ? at : re);
    if (lv && !(i & 7)) g = g0 = .42 * (gl_ += (gv_[i >> 4] - gl_) * (i & 8 ? 1 : .5));
    if (!(i & 7) && lift != 0) g = g0 * std::fmin(5, std::pow(1.2 / (sl + .03), .65 * lift));
    const double a = L[i] * g, b = R[i] * g, m = std::fmax(std::fabs(a), std::fabs(b));
    en = m > en ? m : en + (m - en) * c;
    const double k = en > .9 ? .9 / en : 1;
    L[i] = (float) (a * k); R[i] = (float) (b * k);
    l = std::fmax(l * .99995, m * k);
  }
  slow_env_ = sl; env_ = en; lvl_ = l;
}
// the same with effects: sum → automatic level → effects → output level → limit
void Player::raise(float* L, float* R, int len) {
  const double at = 1 - std::exp(-1 / (sr_ * .004)), re = 1 - std::exp(-1 / (sr_ * .12)), lift = P_.lift;
  double g = 1, sl = slow_env_;
  for (int i = 0; i < len; i++) {
    const double q = std::fmax(std::fabs(L[i]), std::fabs(R[i]));
    sl += (q - sl) * (q > sl ? at : re);
    if (!(i & 7) && lift != 0) g = std::fmin(5, std::pow(1.2 / (sl + .03), .65 * lift));
    L[i] = (float) (L[i] * g); R[i] = (float) (R[i] * g);
  }
  slow_env_ = sl;
}
void Player::limit(float* L, float* R, int len, bool lv) {
  const double c = 2e-4 * 48000 / sr_;
  double g = P_.vol * .42, en = env_, l = lvl_;
  for (int i = 0; i < len; i++) {
    if (lv && !(i & 7)) g = .42 * (gl_ += (gv_[i >> 4] - gl_) * (i & 8 ? 1 : .5));
    const double a = L[i] * g, b = R[i] * g, m = std::fmax(std::fabs(a), std::fabs(b));
    en = m > en ? m : en + (m - en) * c;
    const double k = en > .9 ? .9 / en : 1;
    L[i] = (float) (a * k); R[i] = (float) (b * k);
    l = std::fmax(l * .99995, m * k);
  }
  env_ = en; lvl_ = l;
}
void Player::setSteps(const Step* s, double f, double len) {
  if (!s) { seq_.on = false; return; }
  const bool o = seq_.on;
  seq_.at = o ? std::fmax(seq_.at, (double) now_ + slow_) : (double) now_ + look_ + slow_;
  if (!o) { seq_.i = 0; seq_.n = 0; count_ = 0; }
  for (int i = 0; i < 16; i++) seq_.s[i] = s[i];
  seq_.f = f; seq_.len = len; seq_.on = true;
  M_.align(seq_.n / 4 - (seq_.at - (double) now_) / (len * 4 * sr_));
}
void Player::setSong(const SongEvent* e, int n, double sp, double beats) {
  if (!e) {
    song_.on = false; nl_ = 0;
    for (auto& r : ring_) { int c = 0; for (int i = 0; i < r.np; i++) if (!r.pend[i].song) r.pend[c++] = r.pend[i]; r.np = c; r.held = 0; if (r.next.on && r.next.p.song) r.next.hold = false; }
    return;
  }
  song_ = {true, e, n, 0, sp, beats, (double) now_ + look_ + slow_, 0};
  count_ = 0;
  M_.align((now_ - song_.t0) / sr_ * sp);
}
void Player::render(float* L, float* R, int len) {
  const double n0 = (double) now_;
  if (seq_.on) while (seq_.at - look_ <= n0 + len) {
    const Step& st = seq_.s[seq_.i];
    int i0 = 0;
    while (i0 < 16 && !seq_.s[i0].k) i0++;
    if (st.k) { Hit h; h.f = seq_.f; h.k = st.k; h.a = st.a; h.fresh = P_.rep && (st.a >= 2 || seq_.i == i0); hit(h, seq_.at, 1); }
    send(Event::step, 0, seq_.i, seq_.at);
    seq_.at += seq_.len * sr_; seq_.n++; seq_.i = (seq_.i + 1) % 16;
  }
  if (song_.on) for (int g = 0; g < 64; g++) {
    const SongEvent& x = song_.e[song_.i];
    const double at = song_.t0 + x.t / song_.sp * sr_;
    if (at - look_ > n0 + len) break;
    Hit h;
    h.ring = x.ring; h.v = x.v; h.x = x.x; h.nx = x.nx; h.xs = sr_ / song_.sp; h.f = x.f; h.a = x.a; h.fresh = h.hold = h.song = true; h.skip = x.ring > 0;
    hit(h, std::fmax(n0, at), 1);
    releaseAt(x.ring, at + x.d / song_.sp * sr_);
    send(Event::note, 0, song_.i, at);
    if (++song_.i >= song_.n) { song_.i = 0; song_.t0 += song_.len / song_.sp * sr_; song_.bt += song_.len; }
  }
  const bool lv = M_.use[P_VOL], fl = fx_ && fx_->live(), fm = fl && M_.fx;
  if (!lv) gl_ = P_.vol;
  for (int o = 0; o < len; o += SUB) {
    const int n = std::min(SUB, len - o);
    const double dt = n / sr_, now = (double) now_;
    double mixL[SUB]{}, mixR[SUB]{};
    for (int a = 0; a < active_; a++) {
      Ring& r = ring_[order_[a]];
      if (!r.next.on && r.np && r.pend[0].at - (r.pend[0].sq ? look_ : slow_) <= now && (!M_.on || now >= calm_)) { // with modulation, the web version orders the notes of a chord one after the other: look() takes time there
        calm_ = now + calmStep_;
        const Order p = r.pend[0];
        for (int i = 1; i < r.np; i++) r.pend[i - 1] = r.pend[i];
        r.np--;
        ask(r, p);
      }
      if (r.next.on) {
        Kick& X = r.next;
        if (X.at - now > 0) {
          if (X.path) { const double q = now - X.t0; const int i = (int) q / STR; const double c = r.path[(size_t) i]; r.s = c + (r.path[(size_t) i + 1] - c) * std::fmin(1, (q - i * STR) / std::fmin(STR, X.at - X.t0 - i * STR)); }
          else r.s = X.s0 + (X.q * D - X.s0) * std::fmin(1, (now - X.t0) / std::fmax(1, X.at - X.t0));
        } else if (rows(X.T, 4) >= 4) { // the new state is there: change
          Table* old = r.tab.on ? r.tab.T : nullptr;
          r.tab = X; r.next.on = false;
          const Kick& Y = r.tab;
          if (old) drop(old);
          if (Y.f != 0) r.f = Y.f;
          if (Y.hold) r.held = 1;
          if (Y.wipe) for (int h = 1; h <= H; h++) { const double c = r.zr[h], q = r.zi[h], b = r.cr[h]; r.cr[h] = b * c - r.ci[h] * q; r.ci[h] = b * q + r.ci[h] * c; r.zr[h] = 1; r.zi[h] = 0; }
          r.ep = 0;
          const double A0 = Y.ec ? Y.p.plan.A : Y.A;
          if (Y.ec) { const double a = (P_.form ? P_.form->hold : 1.2) / std::fmax(3, Y.p.plan.A); r.eh = (std::abs(Y.q) * D + a) / (Y.p.plan.n - 1); } // the note goes on: no new envelope, no new expression
          else {
            r.eh = 0;
            r.x = Y.p.x; r.nx = Y.p.nx; r.xs = Y.p.xs; r.x0 = now; r.xi = 0; r.pb = 1; r.gain = 1; r.tilt = 0;
            r.live = Y.p.live;
            if (r.live) { r.bend = Y.p.bend; r.press = Y.p.press; r.timb = Y.p.timb; r.pb = std::pow(2, r.bend / 12); r.gain = loud(r.press); r.tilt = std::fmax(-.01, (.5 - r.timb) * .09); }
            else if (r.x) { r.gain = loud(r.x[2]); r.tilt = std::fmax(-.01, (.5 - r.x[3]) * .09); }
            M_.prop(r.m, Y.p.m);
            M_.start(r.m, r.held);
            if (Y.ky) std::memcpy(r.m.k, ky_[r.n], sizeof r.m.k); else std::memset(r.m.k, 0, sizeof r.m.k);
            M_.cur = &r.m;
            r.sh = -2;
            r.sg = Y.sig / TAU;
            if (Y.plan.on) {
              Order e;
              e.A = Y.A; e.k = Y.plan.k * Y.plan.n; e.sq = 1; e.ec = true; e.plan = Y.plan; e.plan.A = Y.A; e.at = grid(now + Y.plan.t * sr_); e.song = Y.p.song; e.skip = Y.p.skip; e.m = Y.p.m;
              r.ep = 1;
              order(r, e);
            }
          }
          r.s = 0; r.U = Y.nu ? Y.u[Y.nu - 1] : 0; r.A = A0; r.on = true; r.xf = 1; r.al = mv(r, P_FLOW, P_.flow); r.hs = 0; r.lfo = 0;
          if (ev_) {
            Event e{};
            e.type = Event::kick; e.ring = r.n; e.id = Y.T->id; e.at = now; e.q = Y.q; e.A = Y.A; e.k = Y.k; e.keep = Y.keep; e.wipe = Y.wipe; e.sig = Y.sig; e.gam = Y.gam; e.f = r.f * r.pb; e.sine = !P_.form; e.nu = Y.nu; e.raw = Y.raw; e.ec = Y.ec;
            for (int i = 0; i < 5; i++) e.u[i] = Y.u[i];
            ev_->event(e);
          }
        } else r.s = X.q * D;
      }
      for (int i = 0; i < nl_; i++) {
        Later& x = later_[i];
        if (x.ring != r.n || x.at > now) continue;
        if (!calmStep_ && ((r.next.on && r.next.at <= x.at) || (r.np && !r.pend[0].ec && r.pend[0].at <= x.at))) continue; // first the kick of this note
        if (x.type == 0) r.held = 0; else if (r.live) { r.bend = x.a; r.press = x.b; r.timb = x.c; }
        x.ring = -1;
      }
      if (!r.on) continue;
      NoteMod& m = r.m;
      if (m.gate && !r.held) M_.release(m);
      if (M_.on) { M_.calc(m); M_.ease(m, dt); }
      if (!r.next.on) {
        const double f = mv(r, P_FLOW, P_.flow), h = r.held && f > 0 && r.s > brk(r) ? mv(r, P_HALT, P_.halt) : 0;
        r.al += (f * (1 - h) - r.al) * std::fmin(1, dt / .02);
        r.hs += ((h != 0 ? 1 : 0) - r.hs) * std::fmin(1, dt / .15);
        r.s = clampTo(r.s + r.al * dt, -MEM, MEM);
        r.lfo += dt;
      }
      const double s = r.e = r.s + r.hs * P_.breath * .3 * std::fmin(.2, 1.2 / std::fmax(3, r.A)) * std::sin(TAU * .7 * r.lfo), as = std::fabs(s) / D;
      if ((r.x || r.live) && !(now_ & 112)) express(r);
      if (M_.use[T_PITCH] || (M_.use[P_STR] && P_.body)) {
        const double f = r.f * r.pb * (M_.use[T_PITCH] ? std::pow(2, M_.val(m, T_PITCH) / 12) : 1), a2 = M_.use[P_STR] && P_.body ? M_.val(m, P_STR) : -1;
        if (r.sh == -2 || ((f != r.tf || a2 != r.sh || r.tp != -1) && ((a2 < 0 && !P_.part) || !((now_ / SUB + r.n) & 3)))) spin(r, f, a2);
      } else if (r.tf != r.f * r.pb || r.tp != (P_.part ? P_.part->id : 0)) turn(r);
      const double wd = mv(r, T_WIDTH, P_.width), fo = mv(r, P_FORGET, P_.forget), side = (r.sum + r.U + 4.5 * (M_.cloud ? r.sg : P_.temp) * TAU + 20 * P_.lor * TAU) / TAU;
      const double tl = M_.use[T_BRIGHT] ? r.tilt + M_.val(m, T_BRIGHT) : r.tilt;
      r.xf *= .8;
      voice(r, mixL, mixR, n, s, as, s < 0, fo, .46 * sr_, side, std::exp(-.5 * sq(mv(r, P_PICK, P_.pick))), std::cos(wd), std::sin(wd), M_.use[T_LEVEL] ? r.gain * M_.val(m, T_LEVEL) : r.gain, tl != 0 ? std::exp(-tl) : 1);
      M_.step(m, dt);
    }
    for (int i = 0; i < n; i++) { L[o + i] = (float) mixL[i]; R[o + i] = (float) mixR[i]; }
    const int b = o / SUB;
    if (b < GV) {
      if (lv) gv_[b] = M_.cur ? M_.val(*M_.cur, P_VOL) : P_.vol;
      if (fm) {
        // a delay in time with the tempo can be longer than the range of the control: then the modulation changes it by the same factor
        const NoteMod& r = M_.cur ? *M_.cur : idle_;
        double* v = fv_ + b * Fx::NV;
        const double* base = fx_->base();
        for (int j = 0; j < Fx::NV; j++) v[j] = base[j];
        for (int i = T_FX; i < ND; i++) if (M_.use[i]) { const int j = Fx::valueOfFx(target(i).fx); v[j] = M_.val(r, i) * (j == Fx::TIME && base[j] > 2 ? base[j] / 2 : 1); }
      }
    }
    M_.tick(M_.g, M_.cur, dt);
    now_ += n;
    if (nl_) { int c = 0; for (int i = 0; i < nl_; i++) if (later_[i].ring >= 0 && later_[i].at > (double) now_ - sr_) later_[c++] = later_[i]; nl_ = c; }
  }
  if (fl) { raise(L, R, len); fx_->run(L, R, len, fm ? fv_ : nullptr, GV); limit(L, R, len, lv); }
  else master(L, R, len, lv);
}
void Player::state(PlayerState& o) {
  o.count = 0;
  for (int a = 0; a < active_; a++) {
    Ring& r = ring_[order_[a]];
    if (!r.on) continue;
    RingState& q = o.ring[o.count++];
    double v = 0;
    for (int h = 1; h <= H; h++) v += sq(r.cr[h]) + sq(r.ci[h]);
    const Kick& X = r.next;
    q.n = r.n; q.s = r.e;
    q.al = X.on && !X.path ? ((double) now_ < X.at ? (X.q * D - X.s0) * sr_ / std::fmax(1, X.at - X.t0) : 0) : r.al;
    q.f = M_.use[T_PITCH] ? r.tf : r.f * r.pb;
    q.held = r.held != 0; q.wait = r.ep || std::fabs(r.s) < r.eh; q.lv = std::sqrt(v);
    M_.show(r.m, q.m);
  }
  o.level = lvl_; lvl_ = 0;
  o.fx = fx_ && fx_->ringing();
  o.time = (double) now_ / sr_;
  M_.show(M_.cur ? *M_.cur : idle_, o.m);
}
} // namespace pes

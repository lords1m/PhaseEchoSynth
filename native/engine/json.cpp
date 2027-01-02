#include "json.h"
#include <charconv>
#include <cmath>
#include <cstdio>

namespace pes {
static const Json nothing;

const Json& Json::operator[](size_t i) const { return type_ == Array && i < arr_.size() ? arr_[i] : nothing; }
const Json& Json::operator[](const char* key) const {
  for (auto& f : obj_) if (f.first == key) return f.second;
  return nothing;
}
bool Json::has(const char* key) const {
  for (auto& f : obj_) if (f.first == key) return true;
  return false;
}
void Json::set(const std::string& key, Json v) {
  type_ = Object;
  for (auto& f : obj_) if (f.first == key) { f.second = std::move(v); return; }
  obj_.emplace_back(key, std::move(v));
}
void Json::remove(const std::string& key) {
  for (size_t i = 0; i < obj_.size(); i++) if (obj_[i].first == key) { obj_.erase(obj_.begin() + (std::ptrdiff_t) i); return; }
}
bool Json::operator==(const Json& o) const { return type_ == o.type_ && num_ == o.num_ && str_ == o.str_ && arr_ == o.arr_ && obj_ == o.obj_; }

namespace {
struct Reader {
  const char *p, *e;
  bool ok = true;
  void space() { while (p < e && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) p++; }
  bool word(const char* w) { const char* q = p; while (*w) if (q >= e || *q++ != *w++) return false; p = q; return true; }
  static void utf8(std::string& s, unsigned c) {
    if (c < 0x80) s += (char) c;
    else if (c < 0x800) { s += (char) (0xC0 | c >> 6); s += (char) (0x80 | (c & 63)); }
    else if (c < 0x10000) { s += (char) (0xE0 | c >> 12); s += (char) (0x80 | (c >> 6 & 63)); s += (char) (0x80 | (c & 63)); }
    else { s += (char) (0xF0 | c >> 18); s += (char) (0x80 | (c >> 12 & 63)); s += (char) (0x80 | (c >> 6 & 63)); s += (char) (0x80 | (c & 63)); }
  }
  unsigned hex() {
    unsigned v = 0;
    for (int i = 0; i < 4; i++) {
      if (p >= e) { ok = false; return 0; }
      const char c = *p++;
      v = v << 4 | (unsigned) (c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : (ok = false, 0));
    }
    return v;
  }
  std::string string() {
    std::string s;
    p++;
    while (ok) {
      if (p >= e) { ok = false; break; }
      const char c = *p++;
      if (c == '"') return s;
      if ((unsigned char) c < 32) { ok = false; break; }
      if (c != '\\') { s += c; continue; }
      if (p >= e) { ok = false; break; }
      switch (*p++) {
        case '"': s += '"'; break; case '\\': s += '\\'; break; case '/': s += '/'; break;
        case 'b': s += '\b'; break; case 'f': s += '\f'; break; case 'n': s += '\n'; break; case 'r': s += '\r'; break; case 't': s += '\t'; break;
        case 'u': {
          unsigned c1 = hex();
          if (c1 >= 0xD800 && c1 < 0xDC00 && p + 1 < e && p[0] == '\\' && p[1] == 'u') { p += 2; const unsigned c2 = hex(); c1 = c2 >= 0xDC00 && c2 < 0xE000 ? 0x10000 + ((c1 - 0xD800) << 10) + (c2 - 0xDC00) : 0xFFFD; }
          else if (c1 >= 0xD800 && c1 < 0xE000) c1 = 0xFFFD;
          utf8(s, c1);
          break;
        }
        default: ok = false;
      }
    }
    return s;
  }
  Json value(int depth) {
    space();
    if (p >= e || depth > 64) { ok = false; return {}; }
    if (*p == '"') return string();
    if (*p == '{') {
      Json o = Json::object();
      p++; space();
      if (p < e && *p == '}') { p++; return o; }
      while (ok) {
        space();
        if (p >= e || *p != '"') { ok = false; break; }
        std::string k = string();
        space();
        if (p >= e || *p++ != ':') { ok = false; break; }
        o.set(k, value(depth + 1));
        space();
        if (p >= e) { ok = false; break; }
        const char c = *p++;
        if (c == '}') return o;
        if (c != ',') ok = false;
      }
      return {};
    }
    if (*p == '[') {
      Json a = Json::array();
      p++; space();
      if (p < e && *p == ']') { p++; return a; }
      while (ok) {
        a.push(value(depth + 1));
        space();
        if (p >= e) { ok = false; break; }
        const char c = *p++;
        if (c == ']') return a;
        if (c != ',') ok = false;
      }
      return {};
    }
    if (word("true")) return true;
    if (word("false")) return false;
    if (word("null")) return {};
    if (*p != '-' && (*p < '0' || *p > '9')) { ok = false; return {}; }
    double v = 0;
    const auto r = std::from_chars(p, e, v);
    if (r.ec == std::errc::result_out_of_range) { // 1e999 or 1e-999
      ok = false;
      return {};
    }
    if (r.ec != std::errc()) { ok = false; return {}; }
    p = r.ptr;
    return v;
  }
};
} // namespace

Json Json::parse(const std::string& text, bool* ok) {
  Reader r{text.data(), text.data() + text.size()};
  Json j = r.value(0);
  r.space();
  if (r.p != r.e) r.ok = false;
  if (ok) *ok = r.ok;
  return r.ok ? j : Json();
}

static void quote(std::string& out, const std::string& s) {
  out += '"';
  for (const char c : s) {
    if (c == '"') out += "\\\"";
    else if (c == '\\') out += "\\\\";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else if ((unsigned char) c < 32) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", c); out += b; }
    else out += c;
  }
  out += '"';
}
void Json::write(std::string& out) const {
  switch (type_) {
    case Null: out += "null"; break;
    case Bool: out += num_ != 0 ? "true" : "false"; break;
    case Number: {
      if (!std::isfinite(num_)) { out += "null"; break; }
      char b[32];
      const double v = num_ == 0 ? 0 : num_; // no "-0"
      const auto r = std::to_chars(b, b + sizeof b, v); // shortest text that gives the same number, as in JavaScript
      out.append(b, r.ptr);
      break;
    }
    case String: quote(out, str_); break;
    case Array: {
      out += '[';
      for (size_t i = 0; i < arr_.size(); i++) { if (i) out += ','; arr_[i].write(out); }
      out += ']';
      break;
    }
    case Object: {
      out += '{';
      for (size_t i = 0; i < obj_.size(); i++) { if (i) out += ','; quote(out, obj_[i].first); out += ':'; obj_[i].second.write(out); }
      out += '}';
      break;
    }
  }
}
std::string Json::write() const { std::string s; write(s); return s; }
} // namespace pes

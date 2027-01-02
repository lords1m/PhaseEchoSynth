// A small JSON reader and writer, so that the engine, the command line program and the tests need no other library.
#pragma once
#include <string>
#include <utility>
#include <vector>

namespace pes {
class Json {
public:
  enum Type { Null, Bool, Number, String, Array, Object };
  Json() = default;
  Json(bool v) : type_(Bool), num_(v) {}
  Json(int v) : type_(Number), num_(v) {}
  Json(double v) : type_(Number), num_(v) {}
  Json(const char* v) : type_(String), str_(v) {}
  Json(std::string v) : type_(String), str_(std::move(v)) {}
  static Json array() { Json j; j.type_ = Array; return j; }
  static Json object() { Json j; j.type_ = Object; return j; }
  // ok = false: the text is not JSON. The result is then Null
  static Json parse(const std::string& text, bool* ok = nullptr);
  std::string write() const;

  Type type() const { return type_; }
  bool isNull() const { return type_ == Null; }
  bool isNumber() const { return type_ == Number; }
  bool isString() const { return type_ == String; }
  bool isArray() const { return type_ == Array; }
  bool isObject() const { return type_ == Object; }
  bool truthy() const { return type_ == Array || type_ == Object || (type_ == String ? !str_.empty() : num_ != 0 && num_ == num_); } // as in JavaScript
  double num(double d = 0) const { return type_ == Number || type_ == Bool ? num_ : d; }
  const std::string& str() const { return str_; }
  size_t size() const { return type_ == Object ? obj_.size() : arr_.size(); }
  const Json& operator[](size_t i) const;
  const Json& operator[](int i) const { return (*this)[(size_t) i]; }
  const Json& operator[](const char* key) const;
  bool has(const char* key) const;
  void push(Json v) { type_ = Array; arr_.push_back(std::move(v)); }
  void set(const std::string& key, Json v);
  void remove(const std::string& key);
  const std::vector<Json>& items() const { return arr_; }
  const std::vector<std::pair<std::string, Json>>& fields() const { return obj_; }
  bool operator==(const Json& o) const;

private:
  void write(std::string& out) const;
  Type type_ = Null;
  double num_ = 0;
  std::string str_;
  std::vector<Json> arr_;
  std::vector<std::pair<std::string, Json>> obj_;
};
} // namespace pes

/*
 * Minimal runtime that runs a Design Component page (.dc.html) as a normal web page.
 * It reads the <x-dc> template, renders it with the values from the page's
 * Component class, and re-renders (morphing the DOM) whenever setState is called.
 * Supported template syntax: {{path}} holes, <sc-for>, <sc-if>, on* event attributes, <helmet>.
 */
(function () {
  var BOOL = { checked: 1, disabled: 1, selected: 1, hidden: 1, readonly: 1 };
  var VOID = { input: 1, br: 1, img: 1, hr: 1, meta: 1, link: 1 };
  var EVENTS = ['click', 'input', 'change', 'keydown'];
  var HOLE = /\{\{\s*([^}]*?)\s*\}\}/g;
  var WHOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; this._queued = false; }
    setState(patch) {
      this.state = Object.assign({}, this.state, typeof patch === 'function' ? patch(this.state) : patch);
      if (this._queued) return;
      this._queued = true;
      var self = this;
      Promise.resolve().then(function () { self._queued = false; self._render && self._render(); });
    }
    forceUpdate() { this._render && this._render(); }
  }
  window.DCLogic = DCLogic;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var v = scope;
    var parts = path.split('.');
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function interp(str, scope) {
    return str.replace(HOLE, function (_, p) { var v = lookup(p, scope); return v == null ? '' : String(v); });
  }

  function start() {
    var tplEl = document.querySelector('template#dc-tpl') || document.querySelector('x-dc');
    var scriptEl = document.querySelector('script[data-dc-script]');
    if (!tplEl || !scriptEl) return;
    var container = tplEl.content || tplEl;
    var helmet = container.querySelector('helmet');
    if (helmet) {
      Array.prototype.slice.call(helmet.children).forEach(function (n) { document.head.appendChild(n); });
      helmet.remove();
    }
    var template = container;
    var root = document.createElement('div');
    root.id = 'app';
    tplEl.parentNode.insertBefore(root, tplEl);
    tplEl.parentNode.removeChild(tplEl);

    var Component = new Function(scriptEl.textContent + '\n;return Component;')();
    var props = {};
    try { props = JSON.parse(scriptEl.getAttribute('data-props') || '{}'); } catch (e) {}
    var inst = new Component(props);
    var handlers = {};
    var nextId = 0;

    function reg(fn) { var id = 'h' + (nextId++); handlers[id] = fn; return id; }

    function renderNode(node, scope) {
      if (node.nodeType === 3) return esc(interp(node.nodeValue, scope));
      if (node.nodeType !== 1) return '';
      var tag = node.localName;
      if (tag === 'helmet') return '';
      if (tag === 'sc-for') {
        var list = lookup((node.getAttribute('list').match(WHOLE) || [])[1] || '', scope) || [];
        var as = node.getAttribute('as') || 'item';
        var out = '';
        for (var i = 0; i < list.length; i++) {
          var s = Object.create(scope);
          s[as] = list[i];
          s.$index = i;
          out += renderChildren(node, s);
        }
        return out;
      }
      if (tag === 'sc-if') {
        var m = (node.getAttribute('value') || '').match(WHOLE);
        return m && lookup(m[1], scope) ? renderChildren(node, scope) : '';
      }
      var html = '<' + tag;
      Array.prototype.forEach.call(node.attributes, function (a) {
        var name = a.name, val = a.value;
        if (name.indexOf('hint-') === 0) return;
        var w = val.match(WHOLE);
        if (/^on[a-z]+$/i.test(name) && w) {
          var fn = lookup(w[1], scope);
          if (typeof fn === 'function') html += ' data-on-' + name.slice(2).toLowerCase() + '="' + reg(fn) + '"';
          return;
        }
        if (w) {
          var v = lookup(w[1], scope);
          if (BOOL[name]) { if (v) html += ' ' + name; return; }
          html += ' ' + name + '="' + esc(v == null ? '' : v) + '"';
          return;
        }
        html += ' ' + name + '="' + esc(interp(val, scope)) + '"';
      });
      html += '>';
      if (VOID[tag]) return html;
      return html + renderChildren(node, scope) + '</' + tag + '>';
    }
    function renderChildren(node, scope) {
      var out = '';
      for (var c = node.firstChild; c; c = c.nextSibling) out += renderNode(c, scope);
      return out;
    }

    function render() {
      handlers = {}; nextId = 0;
      var vals = inst.renderVals();
      var html = renderChildren(template, vals);
      var next = document.createElement('div');
      next.id = 'app';
      next.innerHTML = html;
      var ae = document.activeElement, aid = ae && ae.id, ss = null, se = null;
      if (ae && ae.selectionStart != null) { ss = ae.selectionStart; se = ae.selectionEnd; }
      morphdom(root, next, { childrenOnly: true });
      if (aid) {
        var again = document.getElementById(aid);
        if (again && document.activeElement !== again) {
          again.focus();
          try { if (ss != null) again.setSelectionRange(ss, se); } catch (e) {}
        }
      }
    }
    inst._render = render;

    EVENTS.forEach(function (type) {
      root.addEventListener(type, function (e) {
        var el = e.target.closest ? e.target.closest('[data-on-' + type + ']') : null;
        while (el && root.contains(el)) {
          var fn = handlers[el.getAttribute('data-on-' + type)];
          if (fn) { fn(e); return; }
          el = el.parentElement && el.parentElement.closest('[data-on-' + type + ']');
        }
      });
    });
    if (inst.componentDidMount) inst.componentDidMount();
    render();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

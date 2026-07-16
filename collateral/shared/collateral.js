/* Pressroom collateral review board (brand-neutral, multi-format).
   Wraps each .poster in a .frame scaled to fit the window, captions it from
   data-title plus the poster's own natural dimensions (formats vary: 1080×1080,
   1080×1350, 1080×1920, 1920×1080), and lets a click toggle 100% scale for
   px-true inspection. `?flat` renders natural size with zero chrome (the
   export/screenshot view). */
(function () {
  var flat = /[?&]flat\b/.test(location.search);
  if (flat) { document.body.classList.add('flat'); }

  var posters = Array.prototype.slice.call(document.querySelectorAll('.poster'));

  posters.forEach(function (p, idx) {
    // Natural (untransformed) canvas size — offsetWidth/Height ignore transform.
    p.dataset.w = p.offsetWidth;
    p.dataset.h = p.offsetHeight;

    var frame = document.createElement('div');
    frame.className = 'frame';
    p.parentNode.insertBefore(frame, p);
    frame.appendChild(p);
    if (flat) {
      frame.style.width = p.dataset.w + 'px';
      frame.style.height = p.dataset.h + 'px';
      return;
    }

    var cap = document.createElement('div');
    cap.className = 'frame-caption';
    cap.innerHTML =
      '<span>' + (p.dataset.title || 'Untitled') + '</span>' +
      '<span class="n">' + (idx + 1) + ' / ' + posters.length +
      ' · ' + p.dataset.w + '×' + p.dataset.h + '</span>';
    frame.parentNode.insertBefore(cap, frame.nextSibling);

    frame.addEventListener('click', function () {
      if (window.getSelection().toString()) return;
      frame.dataset.full = frame.dataset.full === '1' ? '' : '1';
      layout();
      frame.scrollIntoView({ block: 'nearest' });
    });
  });

  function layout() {
    if (flat) return;
    posters.forEach(function (p) {
      var w = +p.dataset.w, h = +p.dataset.h;
      var frame = p.parentNode;
      var fit = Math.min(1, (window.innerWidth - 48) / w);
      var s = frame.dataset.full === '1' ? 1 : fit;
      p.style.transform = 'scale(' + s + ')';
      frame.style.width = w * s + 'px';
      frame.style.height = h * s + 'px';
      frame.style.cursor = s < 1 ? 'zoom-in' : 'zoom-out';
    });
  }
  window.addEventListener('resize', layout);
  layout();
})();

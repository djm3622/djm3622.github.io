---
layout: page
title: Plugins
permalink: /plugins/
description: Plugins and software tools from David Millard.
---

<section class="plugin" aria-labelledby="plugins-heading">
  <header class="page-head plugin-head">
    <p class="eyebrow">Audio plugin</p>
    <h1 id="plugins-heading">SineSoda</h1>
    <p class="lead">Fifteen ways to look at the same sound, live.</p>
    <a class="action-link plugin-open" href="{{ '/SineSoda/' | relative_url }}" data-full-navigation>Open SineSoda<span class="arrow arrow--out" aria-hidden="true"></span></a>
  </header>

  <div class="waveform plugin-wave" data-waveform="static" aria-hidden="true"></div>

  <div class="plugin-stage">
    <div class="frame plugin-window">
      <div class="plugin-bar" aria-hidden="true">
        <span class="plugin-dots"><span></span><span></span><span></span></span>
        <span class="plugin-address">notdavidmill.dev/SineSoda</span>
      </div>
      <iframe
        class="plugin-preview"
        src="{{ '/SineSoda/' | relative_url }}"
        title="Live preview of the SineSoda website"
        loading="eager">
      </iframe>
    </div>
  </div>
</section>

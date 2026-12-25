---
layout: page
title: Presentations
permalink: /presentations/
description: Research presentations by David Millard, including work on self-supervised representation learning for audio information research.
---

<section class="section section--first pres">
  <div class="section-label">
    <p class="meta">SANE 2026 poster</p>
  </div>

  <div class="section-body section-body--wide">
    <h2>Discrete Parameter Estimation for DDSP Source Separation</h2>
    <p class="pres-summary">Poster presented with Andrea Cogliati at SANE 2026 (Speech and Audio in the Northeast) at MIT. It studies how to fit the integer loop delay and pluck position of a Karplus–Strong string model, where gradient descent breaks down, comparing exhaustive search, pitch estimation, continuous relaxations, and learned categorical estimators (REINFORCE, Gumbel-Softmax) on mixtures of up to seven strings.</p>

    <div class="frame pres-embed pres-embed--poster">
      <iframe
        src="{{ '/assets/presentations/sane2026_poster.pdf' | relative_url }}#view=FitH&navpanes=0"
        title="Discrete Parameter Estimation for DDSP Source Separation"
        loading="lazy"
        allowfullscreen>
      </iframe>
    </div>

    <p class="actions">
      <a class="action-link" href="{{ '/assets/presentations/sane2026_poster.pdf' | relative_url }}" target="_blank">Open PDF<span class="arrow arrow--out" aria-hidden="true"></span></a>
    </p>
  </div>
</section>

<section class="section pres">
  <div class="section-label">
    <p class="meta">Audio information research</p>
  </div>

  <div class="section-body section-body--wide">
    <h2>Self-Supervised Representation Learning for Audio Information Research</h2>
    <p class="pres-summary">This presentation covers the development of self-supervised representation learning for audio information research, including WaveNet, wav2vec, VQ-wav2vec, wav2vec 2.0, HuBERT, and WavLM.</p>

    <div class="frame pres-embed">
      <iframe
        src="{{ '/assets/presentations/maad_week3.pdf' | relative_url }}#view=FitH&navpanes=0"
        title="Self-Supervised Representation Learning for Audio Information Research"
        loading="lazy"
        allowfullscreen>
      </iframe>
    </div>

    <p class="actions">
      <a class="action-link" href="{{ '/assets/presentations/maad_week3.pdf' | relative_url }}" target="_blank">Open PDF<span class="arrow arrow--out" aria-hidden="true"></span></a>
      <a class="action-link" href="{{ '/assets/presentations/maad_week3.pptx' | relative_url }}">Download PowerPoint<span class="arrow arrow--down" aria-hidden="true"></span></a>
    </p>
  </div>
</section>

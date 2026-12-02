const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));

export function ProductGatewayTemplate(product) {
  const { productName, productLogo, productHeadline, productBlurb, productPrice,
    productAccentColor, heroAsset, mobileHeroAsset, loginRoute, demoRoute } = product;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#151311">
  <meta name="description" content="${escape(productBlurb)}">
  <meta property="og:title" content="${escape(productName)}">
  <meta property="og:image" content="${escape(heroAsset)}">
  <title>${escape(productName)}</title>
  <link rel="icon" href="${escape(productLogo)}" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap">
  <link rel="stylesheet" href="/assets/gateway.css">
  <script defer src="/assets/gateway.js"></script>
</head>
<body style="--accent:${escape(productAccentColor)}">
  <main class="gateway">
    <div class="panel">
      <header class="brand"><img src="${escape(productLogo)}" alt="" width="44" height="44"><span>${escape(productName)}</span></header>
      <div class="copy">
        <h1>${productHeadline.map((line) => `<span>${escape(line)}</span>`).join("")}</h1>
        <p class="summary">${escape(productBlurb)}</p>
        <p class="price"><bdi>${escape(productPrice.amount)}</bdi><span>${escape(productPrice.currency)}</span></p>
        <div class="actions">
          <a class="action login" href="${escape(loginRoute)}">تسجيل الدخول</a>
          <form method="post" action="${escape(demoRoute)}"><button class="action trial" type="submit">جرّب النظام</button></form>
        </div>
      </div>
      <footer class="credit" dir="ltr">by <b>TARVICO</b></footer>
    </div>
    <figure class="art">
      <picture>
        ${mobileHeroAsset ? `<source media="(max-width: 850px)" srcset="${escape(mobileHeroAsset.src)}" width="${escape(mobileHeroAsset.width)}" height="${escape(mobileHeroAsset.height)}">` : ""}
        <img src="${escape(heroAsset)}" alt="" width="1050" height="1312" fetchpriority="high">
      </picture>
    </figure>
  </main>
</body>
</html>`;
}

export function demoMessage(title, message, loginRoute) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>
<link rel="stylesheet" href="/assets/gateway.css"></head><body class="status-page">
<main class="status-panel"><h1>${escape(title)}</h1><p>${escape(message)}</p>
<div class="actions"><a class="action trial" href="/">العودة للبوابة</a><a class="action login" href="${escape(loginRoute)}">تسجيل الدخول</a></div>
</main></body></html>`;
}

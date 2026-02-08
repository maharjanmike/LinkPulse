(() => {
  const anchors = document.querySelectorAll("a[href]");
  const links = [];

  anchors.forEach((a) => {
    const url = a.href;

    // Filter out non-HTTP schemes
    if (
      !url.startsWith("http://") &&
      !url.startsWith("https://")
    ) {
      return;
    }

    const text =
      (a.textContent || "").trim().substring(0, 200) ||
      a.title ||
      a.getAttribute("aria-label") ||
      url;

    links.push({
      url,
      text,
      title: a.title || "",
      index: links.length,
    });
  });

  return links;
})();

(function () {
  // 위로 올리면 머리글이 다시 나온다. 아래로 읽는 동안에는 숨어서 글을 가리지 않는다.
  const bar = document.querySelector("[data-site-header]");
  if (bar) {
    const root = document.documentElement;
    // 시작할 때 스크롤 위치를 묻지 않는다. 물으면 글꼴이 오기 전에 배치를 1번 더 해서 화면이 늦어진다.
    let last = null, up = 0, quiet = 0;
    const set = (state) => {
      if (root.dataset.head === state) return;
      if (state) root.dataset.head = state;
      else delete root.dataset.head;
    };
    addEventListener("scroll", () => {
      const now = Math.max(0, Math.min(scrollY, root.scrollHeight - innerHeight));
      const step = last === null ? 0 : now - last;
      last = now;
      if (now <= bar.offsetHeight / 4) { up = 0; set(""); return; }
      if (step < 0) up -= step;
      else if (step > 0) up = 0;
      if (Date.now() < quiet) { if (root.dataset.head) set("away"); return; }
      if (up > 24) set("near");
      else if (step > 0 && root.dataset.head) set("away");
    }, { passive: true });
    // 글 안의 자리로 옮겨 갈 때는 머리글이 그 제목을 덮지 않게 한다
    document.addEventListener("click", (event) => {
      if (!event.target.closest?.('a[href*="#"], [data-peek-move]')) return;
      quiet = Date.now() + 900;
      if (root.dataset.head) set("away");
    }, { capture: true });
    // Tab 키로 옮겨 갈 때, 머리글 안이면 보이고 본문이면 비켜 준다
    let tabbing = false;
    addEventListener("keydown", (event) => { tabbing = event.key === "Tab"; }, { capture: true });
    addEventListener("pointerdown", () => { tabbing = false; }, { capture: true, passive: true });
    document.addEventListener("focusin", (event) => {
      if (bar.contains(event.target)) { if (root.dataset.head) set("near"); return; }
      if (!tabbing) return;
      quiet = Date.now() + 700;
      if (root.dataset.head) set("away");
    });
  }

  // 같은 화면 안의 가까운 곳으로 갈 때만 부드럽게 옮긴다. 먼 곳과 다른 화면에서 온 길은 바로 도착한다.
  let gliding = 0;
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.('a[href*="#"]');
    if (!link || link.pathname !== location.pathname || link.hash.length < 2) return;
    const goal = document.getElementById(decodeURIComponent(link.hash.slice(1)));
    const root = document.documentElement;
    clearTimeout(gliding);
    if (!goal || Math.abs(goal.getBoundingClientRect().top) > innerHeight * 1.5) { delete root.dataset.glide; return; }
    root.dataset.glide = "";
    gliding = setTimeout(() => { delete root.dataset.glide; }, 900);
  }, { capture: true });

  const pathName = /^\/books\/becoming-a-dad\/prologue(?:\.html)?\/?$/.test(location.pathname) ? "reading"
    : /^\/books(?:\/|\.html$|$)/.test(location.pathname) ? "book"
    : /^\/media(?:\/|\.html$|$)/.test(location.pathname) ? "media"
    : /^\/(?:apps|galpi|diary)(?:\/|\.html$|$)/.test(location.pathname) ? "apps"
    : decodeURIComponent(location.pathname.split("/").pop() || "index.html");
  const current = pathName === "index.html" || pathName === "a.html" || pathName === "b.html"
    ? "home"
    : pathName.replace(/\.html$/, "");
  const readingCurrent = location.pathname.startsWith("/guide/") || current === "reading" || current === "article" || current.startsWith("article-");
  const header = document.querySelector("[data-site-header]");
  const footer = document.querySelector("[data-site-footer]");

  if (header && !header.querySelector(".site-header")) {
    header.innerHTML = `
      <a class="skip-link" href="#main">본문으로 바로가기</a>
      <header class="site-header">
        <a class="wordmark" href="/" aria-label="마음기록소 홈">마음기록소</a>
        <nav class="site-menu" aria-label="주요 메뉴">
          <a href="/books" ${current === "book" ? 'aria-current="page"' : ""}>책</a>
          <a href="/reading" ${readingCurrent ? 'aria-current="page"' : ""}>읽을거리</a>
          <a href="/media" ${current === "media" ? 'aria-current="page"' : ""}>미디어</a>
          <a href="/apps" ${current === "apps" ? 'aria-current="page"' : ""}>앱</a>
          <a href="/about" ${current === "about" ? 'aria-current="page"' : ""}>출판사 소개</a>
        </nav>
      </header>`;
  }

  if (footer && !footer.querySelector(".footer-legal")) {
    footer.innerHTML = `
      <footer class="site-footer">
        <div class="footer-legal">
          <p><span>상호 마음기록소</span> <span>대표자 안계훈</span> <span>사업자등록번호 557-13-02917</span></p>
          <p>사업장 주소 경기도 이천시 대월면 사동로176, 2층 202호</p>
          <p><span>이메일 <a href="mailto:hello@doencourage.com">hello@doencourage.com</a></span> <span>호스팅서비스제공자 Cloudflare, Inc.</span></p>
          <p><a href="https://doencourage.com/terms/">검사 서비스 이용약관</a> <a href="https://doencourage.com/privacy/">개인정보처리방침</a></p>
          <p class="copyright">© 2026 마음기록소</p>
        </div>
      </footer>`;
  }

  const bookRotator = document.querySelector("[data-book-rotator]");
  if (bookRotator) {
    const bookObject = bookRotator.querySelector(".book-object");
    const rotationStatus = document.querySelector("#book-rotation-status");
    const stateLabels = {
      front: "앞표지",
      side: "책등 방향",
      back: "뒤표지"
    };
    let bookState = "front";
    let rotation = 0;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let horizontalLock = false;
    let suppressClick = false;

    const updateBook = (nextRotation, nextState, announce) => {
      rotation = nextRotation;
      bookState = nextState;
      bookObject.style.setProperty("--book-rotation", `${rotation}deg`);
      bookRotator.dataset.bookState = bookState;
      if (announce && rotationStatus) {
        rotationStatus.textContent = `현재 ${stateLabels[bookState]}입니다.`;
      }
    };

    const turnBook = (direction) => {
      if (direction > 0) {
        if (bookState === "front") updateBook(rotation + 40, "side", true);
        else if (bookState === "side") updateBook(rotation + 140, "back", true);
        else updateBook(rotation + 180, "front", true);
      } else if (bookState === "front") {
        updateBook(rotation - 180, "back", true);
      } else if (bookState === "back") {
        updateBook(rotation - 140, "side", true);
      } else {
        updateBook(rotation - 40, "front", true);
      }
    };

    const finishPointer = (event, allowTurn) => {
      if (event.pointerId !== pointerId) return;
      if (Number.isFinite(event.clientX)) lastX = event.clientX;
      if (Number.isFinite(event.clientY)) lastY = event.clientY;
      const finishedPointerId = pointerId;
      const dx = lastX - startX;
      const dy = lastY - startY;
      suppressClick = !allowTurn || Math.hypot(dx, dy) > 8;
      pointerId = null;
      horizontalLock = false;
      bookRotator.classList.remove("is-gesturing");
      bookObject.getBoundingClientRect();
      if (bookRotator.hasPointerCapture?.(finishedPointerId)) {
        bookRotator.releasePointerCapture(finishedPointerId);
      }
      if (allowTurn && Math.abs(dx) >= 35 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        turnBook(dx > 0 ? 1 : -1);
      }
    };

    bookRotator.addEventListener("pointerdown", (event) => {
      if (pointerId !== null || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
      pointerId = event.pointerId;
      suppressClick = false;
      startX = event.clientX;
      startY = event.clientY;
      lastX = event.clientX;
      lastY = event.clientY;
      horizontalLock = false;
      bookRotator.classList.add("is-gesturing");
    });

    bookRotator.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointerId) return;
      lastX = event.clientX;
      lastY = event.clientY;
      const dx = lastX - startX;
      const dy = lastY - startY;
      if (!horizontalLock && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        horizontalLock = true;
        bookRotator.setPointerCapture?.(pointerId);
      }
    });

    bookRotator.addEventListener("pointerup", (event) => finishPointer(event, true));
    bookRotator.addEventListener("pointercancel", (event) => finishPointer(event, false));
    bookRotator.addEventListener("lostpointercapture", (event) => {
      // A touch starts with implicit capture on the cover image. Its release
      // bubbles here when capture transfers to the rotator; the swipe continues.
      if (event.target !== bookRotator) return;
      const lostPointerId = event.pointerId;
      window.setTimeout(() => {
        if (pointerId === lostPointerId && !bookRotator.hasPointerCapture?.(lostPointerId)) finishPointer(event, false);
      }, 0);
    });
    window.addEventListener("pointerup", (event) => finishPointer(event, true));
    window.addEventListener("pointercancel", (event) => finishPointer(event, false));
    bookRotator.addEventListener("dragstart", (event) => event.preventDefault());
    bookRotator.addEventListener("click", (event) => {
      // A completed swipe can also produce a click. Turn only once per gesture;
      // keyboard activation (detail 0) remains available after any cancellation.
      if (event.detail !== 0 && suppressClick) {
        suppressClick = false;
        return;
      }
      turnBook(1);
    });

    bookRotator.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      bookRotator.classList.remove("is-gesturing");
      if (event.key === "ArrowRight") turnBook(1);
      else if (event.key === "ArrowLeft") turnBook(-1);
      else if (event.key === "Home") updateBook(0, "front", true);
      else updateBook(180, "back", true);
    });

    updateBook(0, "front", false);
  }

  // 본문 미리보기: 글 제목이나 화살표로 넘기고, 지금 보는 글을 표시한다
  document.querySelectorAll("[data-peek]").forEach((peek) => {
    const view = peek.querySelector(".peek-window");
    const tabs = [...peek.querySelectorAll(".peek-tabs a")];
    const starts = tabs.map((tab) => document.getElementById(tab.hash.slice(1)));
    const move = peek.querySelector(".peek-move");
    const buttons = [...peek.querySelectorAll("[data-peek-move]")];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const side = () => parseFloat(getComputedStyle(view).scrollPaddingLeft) || 0;
    const place = (item) => item.getBoundingClientRect().left - view.getBoundingClientRect().left - side();
    const slide = (left) => view.scrollBy({ left, behavior: calm.matches ? "auto" : "smooth" });
    const pages = [...view.querySelectorAll("li")];
    const counter = peek.querySelector("[data-peek-count]");
    const reader = peek.querySelector("[data-peek-read]");
    let current = -1;
    let anchor = 0;
    let width = 0;

    const update = () => {
      const atEnd = view.scrollLeft >= view.scrollWidth - view.clientWidth - 4;
      let now = 0;
      starts.forEach((item, index) => { if (place(item) <= 40) now = index; });
      if (atEnd) now = starts.length - 1;
      buttons[0].disabled = view.scrollLeft <= 4;
      buttons[1].disabled = atEnd;
      let page = pages.findIndex((item) => place(item) > -item.offsetWidth / 2);
      if (page < 0 || atEnd) page = pages.length - (innerWidth > 900 && pages.at(-1).classList.contains("facing") ? 2 : 1);
      const pair = innerWidth > 900 && pages[page + 1]?.classList.contains("facing");
      counter.textContent = (page + 1) + (pair ? "-" + (page + 2) : "") + " / " + pages.length;
      const text = pages[page].dataset.read || (pair && pages[page + 1].dataset.read) || "";
      if (reader) { reader.hidden = !text; if (text) reader.setAttribute("href", text); }
      if (now === current) return;
      current = now;
      tabs.forEach((tab, index) => {
        if (index === now) tab.setAttribute("aria-current", "true");
        else tab.removeAttribute("aria-current");
      });
      const row = tabs[now].parentElement;
      if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: tabs[now].offsetLeft - tabs[0].offsetLeft, behavior: calm.matches ? "auto" : "smooth" });
    };

    tabs.forEach((tab, index) => tab.addEventListener("click", (event) => {
      event.preventDefault();
      goal = null;
      slide(place(starts[index]));
    }));
    // 넘어가는 동안 또 누르면 지금 보이는 쪽이 아니라 가고 있는 쪽에서 1번 더 넘긴다
    let goal = null;
    let still = 0;
    const settle = (wait) => { clearTimeout(still); still = setTimeout(() => { goal = null; }, wait); };
    view.addEventListener("scroll", () => { if (goal) settle(150); }, { passive: true });
    view.addEventListener("pointerdown", () => { goal = null; }, { passive: true });
    view.addEventListener("wheel", () => { goal = null; }, { passive: true });
    const turn = (way) => {
      const sheets = pages.filter((item) => innerWidth <= 900 || !item.classList.contains("facing"));
      const going = sheets.indexOf(goal);
      const next = going >= 0 ? sheets[going + way]
        : way > 0 ? sheets.find((item) => place(item) > 8) : sheets.filter((item) => place(item) < -8).pop();
      if (!next) return;
      goal = next;
      settle(400);
      slide(place(next));
    };
    buttons.forEach((button) => button.addEventListener("click", () => turn(Number(button.dataset.peekMove))));
    view.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      turn(event.key === "ArrowRight" ? 1 : -1);
    });
    let waiting = false;
    view.addEventListener("scroll", () => {
      if (waiting || !width) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        if (pages[0].offsetWidth === width) anchor = Math.max(0, pages.findIndex((item) => place(item) > -item.offsetWidth / 2));
        update();
      });
    }, { passive: true });
    // 창 크기가 바뀌어 쪽이 커지거나 작아져도 보던 쪽을 그대로 둔다
    window.addEventListener("resize", () => {
      if (!width) return;
      if (pages[0].offsetWidth !== width) {
        width = pages[0].offsetWidth;
        view.scrollBy({ left: place(pages[anchor]), behavior: "instant" });
      }
      update();
    });
    move.hidden = false;
    // 크기를 재면 화면 전체 배치를 앞당겨 계산하게 된다. 가까이 내려왔을 때 처음 잰다.
    new IntersectionObserver((entries, watcher) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watcher.disconnect();
      width = pages[0].offsetWidth;
      update();
    }, { rootMargin: "800px 0px" }).observe(peek);
  });

  document.querySelectorAll("[data-copy-text], [data-copy-source]").forEach((button) => {
    button.addEventListener("click", async () => {
      const sourceId = button.dataset.copySource;
      const source = sourceId ? document.getElementById(sourceId) : null;
      // 서지정보 표는 「이름: 값」을 1줄씩 복사한다
      const facts = source?.matches("dl") ? [...source.querySelectorAll("dt")].map((name) => `${name.textContent.trim()}: ${name.nextElementSibling.textContent.trim()}`).join("\n") : "";
      const value = button.dataset.copyText || (facts && [button.dataset.copyTitle, facts].filter(Boolean).join("\n")) || source?.textContent?.trim() || "";
      const status = document.getElementById(button.dataset.copyStatus || "");
      try {
        if (!value || !navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
        await navigator.clipboard.writeText(value);
        if (status) status.textContent = button.dataset.copySuccess || "복사했습니다.";
      } catch (_error) {
        if (status) status.textContent = button.dataset.copyFailure || "복사하지 못했습니다. 직접 선택해 복사해 주세요.";
      }
    });
  });

  // 메일 프로그램이 없는 PC 에서는 메일 링크를 눌러도 아무 일이 없다. 창이 뜨지 않으면 주소를 복사해 주고 알린다
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.('a[href^="mailto:"]');
    if (!link) return;
    const address = link.getAttribute("href").slice(7).split("?")[0];
    let opened = false;
    const open = () => { opened = true; };
    addEventListener("blur", open, { once: true });
    document.addEventListener("visibilitychange", open, { once: true });
    setTimeout(async () => {
      removeEventListener("blur", open);
      document.removeEventListener("visibilitychange", open);
      if (opened) return;
      const place = link.closest(".pub-actions, .button-row, p, li, dd") || link;
      const note = place.nextElementSibling?.matches(".mail-note") ? place.nextElementSibling : document.createElement("p");
      note.className = "copy-status mail-note";
      note.setAttribute("role", "status");
      note.textContent = "";
      place.after(note);
      let copied = true;
      try { await navigator.clipboard.writeText(address); } catch (_) { copied = false; }
      note.textContent = "메일 창이 열리지 않았나요? " + (copied ? `${address} 주소를 복사해 두었으니 쓰시는 메일에 붙여 보내 주세요.` : `${address} 주소로 보내 주세요.`)
        + (link.href.includes("body=") && document.getElementById("submission-template") ? " 출간기획서 항목은 「양식 복사」로 가져가실 수 있습니다." : "");
    }, 1200);
  });

  // 글 공유: 휴대폰에서는 기기의 공유 창을, 그 밖에는 주소 복사를 쓴다
  document.querySelectorAll("[data-share]").forEach((button) => {
    const status = button.parentElement.querySelector(".copy-status");
    const address = document.querySelector('link[rel="canonical"]')?.href || location.href.split("#")[0];
    const native = Boolean(navigator.share) && matchMedia("(pointer: coarse)").matches;
    if (native) button.textContent = "이 글 공유하기";
    button.addEventListener("click", async () => {
      if (native) {
        try { await navigator.share({ title: document.title, url: address }); return; }
        catch (error) { if (error.name === "AbortError") return; }
      }
      try {
        await navigator.clipboard.writeText(address);
        status.textContent = button.dataset.copySuccess;
      } catch (_) {
        status.textContent = button.dataset.copyFailure;
      }
    });
  });

  const results = document.querySelector("[data-reading-results]");
  if (!results) return;
  const searchInput = document.querySelector("[data-reading-search]");
  const clearButton = document.querySelector("[data-search-clear]");
  const filterButtons = [...document.querySelectorAll("button[data-topic]")];
  const kindButtons = [...document.querySelectorAll("button[data-kind]")];
  const count = document.querySelector("[data-reading-count]");
  const more = document.querySelector("[data-reading-more]");
  const magazine = document.querySelector("[data-reading-magazine]");
  const params = new URLSearchParams(location.search);
  const legacyTopics = {start:"assessment",jinro:"career",gijil:"temperament",yangyuk:"parenting",jineung:"intelligence"};
  const labels = Object.fromEntries(filterButtons.map(b => [b.dataset.topic, b.textContent.trim()]));
  const staticPosts = [...results.querySelectorAll("[data-post]")].map(item => ({
    id:item.dataset.id, title:item.dataset.title, description:item.dataset.description,
    category:item.dataset.category, topics:(item.dataset.topics || "").split(",").filter(Boolean),
    url:item.getAttribute("href"), source:item.dataset.source, publishedAt:item.dataset.publishedAt || "",
    book:item.dataset.bookTitle && item.dataset.bookImprint
      ? {title:item.dataset.bookTitle, imprint:item.dataset.bookImprint, cover:item.dataset.book} : undefined
  }));
  const requestedTopic = params.get("topic") || legacyTopics[location.hash.slice(1)] || "all";
  const state = {posts:staticPosts, topic:labels[requestedTopic] ? requestedTopic : "all",
    category:["excerpt","psychology"].includes(params.get("kind")) ? params.get("kind") : "all",
    query:params.get("q") || "", limit:Math.max(12, Number(history.state?.limit) || 12)};
  searchInput.value = state.query;
  const kindLabel = kind => kind === "excerpt" ? "책에서 꺼낸 글" : "부모를 위한 글";
  const groups = [["excerpt", "책에서 꺼낸 글"], ["psychology", "부모를 위한 글"]];
  function safeUrl(raw) {
    try {
      const url = new URL(raw, location.href);
      return url.origin === location.origin && ["http:","https:"].includes(url.protocol) ? url : null;
    } catch (_) { return null; }
  }
  // 목록에는 소개의 앞 문장만 보인다(reading_catalog.py의 lead와 같은 규칙)
  function lead(text) {
    const [first, ...rest] = text.replace("임상심리전문가가 ", "").replace(/([.?!])\s+/g, "$1\n").split("\n");
    let shown = first;
    for (const sentence of rest) {
      if (shown.length + 1 + sentence.length > 64) break;
      shown += " " + sentence;
    }
    return shown;
  }
  // 「부모 유형 — 철의 마라토너」는 이름을 앞에, 갈래를 뒤에 옅게 둔다(reading_catalog.py의 heading_html과 같은 규칙)
  function fillHeading(heading, title) {
    let [main, sub] = title.split(" — ");
    if (!sub) { heading.textContent = title; return; }
    if (main.endsWith("유형")) [main, sub] = [sub, main];
    const small = document.createElement("small");
    small.textContent = sub;
    heading.append(main + " ", small);
  }
  function createPost(post) {
    const url = safeUrl(post.url);
    if (!url) return null;
    const link = document.createElement("a");
    link.className = "reading-item";
    link.href = url.href;
    link.dataset.post = "";
    link.dataset.id = post.id;
    const meta = document.createElement("div");
    meta.className = "reading-meta";
    const classification = document.createElement("div");
    classification.className = "article-classification";
    (post.topics || []).map(key => labels[key]).filter(Boolean).forEach(label => {
      const topic = document.createElement("span");
      topic.className = "topic-label";
      topic.textContent = label;
      classification.append(topic);
    });
    if (classification.childElementCount) meta.append(classification);
    if (post.book) {
      link.dataset.book = post.book.cover || (String(post.book.url || "").startsWith("/books/becoming-a-dad") ? "essay" : "career");
      const book = document.createElement("span");
      book.className = "book-reference reading-book";
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      for (const [name,value] of Object.entries({class:"ui-icon",width:"20",height:"20",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.6","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",focusable:"false"})) icon.setAttribute(name,value);
      for (const d of ["M12 5.5C9.4 3.8 6.4 3.8 3 4.5v15c3.4-.7 6.4-.7 9 1 2.6-1.7 5.6-1.7 9-1v-15c-3.4-.7-6.4-.7-9 1Z","M12 5.5v15"]) {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", d);
        icon.append(path);
      }
      const title = document.createElement("span");
      title.textContent = post.book.title;
      book.append(icon,title);
      meta.append(book);
    }
    const title = document.createElement("h3");
    fillHeading(title, tie(post.title));
    const description = document.createElement("p");
    description.textContent = tie(lead(post.description));
    link.append(meta, title, description);
    return link;
  }
  // 「안 맞을 때」의 「안」처럼 짧은 말이 줄 끝에 홀로 남지 않게 한다. 다른 화면은 만들 때 같은 처리를 한다(export_domain.py)
  function tie(text) {
    return text.replace(/(^|[^가-힣])([몇안못한두세네첫열]|다섯|여섯|일곱|여덟|아홉|스무) (?=[가-힣])/g, "$1$2\u00a0").replace(/([는은]) (?=[게건걸][ ,?])/g, "$1\u00a0");
  }
  // 잡지식 배치의 「N편 더 보기」. 펼친 주제를 적어 두어 글을 읽고 뒤로 와도 펼쳐져 있다.
  const opened = new Set(history.state?.open || []);
  const moreRows = [...document.querySelectorAll("[data-mz-more]")];
  function showRows(button) {
    const open = opened.has(button.dataset.mzMore);
    button.setAttribute("aria-expanded", String(open));
    button.textContent = open ? "접기" : button.dataset.closed;
    button.parentElement.querySelectorAll(".mz-extra").forEach(row => { row.hidden = !open; });
  }
  moreRows.forEach(button => {
    showRows(button);
    button.addEventListener("click", () => {
      const key = button.dataset.mzMore;
      if (!opened.delete(key)) opened.add(key);
      showRows(button);
      saveFilters();
    });
  });
  function saveFilters() {
    const url = new URL(location.href);
    for (const [key,value] of [["q",state.query.trim()],["topic",state.topic],["kind",state.category]]) {
      if (!value || value === "all") url.searchParams.delete(key);
      else url.searchParams.set(key,value);
    }
    if (legacyTopics[url.hash.slice(1)]) url.hash = "";
    // 펼친 글 수도 적어 둔다. 글을 읽고 뒤로 왔을 때 보던 곳이 그대로 있다.
    history.replaceState({limit: state.limit, open: [...opened]},"",url);
  }
  // 찾은 글을 읽고 뒤로 오면, 본문 낱말까지 찾아 목록이 다 채워진 뒤에 보던 위치로 돌아간다
  let seen = Number(history.state?.y) || 0;
  addEventListener("pagehide", () => history.replaceState({ limit: state.limit, open: [...opened], y: Math.round(scrollY) }, ""));
  for (const name of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(name, () => { seen = 0; }, { once: true, passive: true });
  function goBackTo() {
    if (seen) scrollTo({ top: seen, behavior: "instant" });
    seen = 0;
  }
  // 본문 낱말은 찾기 칸을 처음 쓸 때 받는다. 받지 못해도 제목과 소개로는 찾는다.
  let bodies = null, asked = false;
  function takeWords() {
    if (asked || !searchInput.dataset.words) return;
    asked = true;
    fetch(searchInput.dataset.words).then(answer => answer.ok ? answer.json() : Promise.reject())
      .then(words => { bodies = words; if (state.query.trim()) { render(); goBackTo(); } }).catch(() => { asked = false; });
  }
  // 띄어쓰기가 달라도 찾는다. 에세이 글에는 소개에 없는 핵심 낱말을 더해 둔다
  const squeeze = (text) => text.normalize("NFC").toLocaleLowerCase("ko-KR").replace(/\s+/g, "");
  // 「다정한 부모」를 「한부모」로 잡지 않게, 띄어쓰기를 넘는 것은 낱말 첫 글자부터 맞을 때만 센다
  const finder = (word) => {
    const loose = new RegExp("(?:^|[^0-9a-z가-힣])" + [...word].map(letter => letter.replace(/[^0-9a-z가-힣]/, "\\$&")).join("\\s*"));
    return (text) => text.includes(word) || loose.test(text);
  };
  const extraWords = (post) => post.url.startsWith("/books/becoming-a-dad/") ? "난임 시험관 시술 임신 남편 난임 일기" : "";
  // 찾은 글이 0편일 때만, 글에 쓴 말로 바꾸어 1번 더 찾는다. 글이 실제로 있는 말만 넣는다(시험 test_search_words.py)
  const ALIKE = { "폰": "스마트폰", "스마트폰중독": "스마트폰", "인공지능": "AI", "아이큐": "IQ", "할머니": "조부모", "할아버지": "조부모", "자매": "형제", "남매": "형제", "이혼": "한부모", "꿈": "장래희망", "중2병": "사춘기", "말대꾸": "반항", "자존감": "자신감", "과잉보호": "간섭", "과보호": "간섭", "내성적": "소심", "수줍음": "낯가림", "의욕": "무기력", "떼쓰기": "고집", "육아스트레스": "번아웃", "인공수정": "시험관", "게임중독": "게임", "공부안함": "공부", "엠비티아이": "MBTI" };
  function resetFilters() {
    searchInput.value = "";
    Object.assign(state, { query: "", topic: "all", category: "all", limit: 12 });
    render();
    searchInput.focus();
  }
  // 한글은 치는 중간에 「사ㅊ」, 「사추」를 거친다. 치는 동안에는 앞 결과를 그대로 두고, 손을 멈추면 0편이라고 알린다
  let waiting = 0;
  function render(first, typing) {
    clearTimeout(waiting);
    const said = state.query.replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, "").trim() || state.query;
    const needle = squeeze(said);
    const inKind = state.posts.filter(post => state.category === "all" || post.category === state.category);
    const has = topic => topic === "all" || inKind.some(post => (post.topics || []).includes(topic));
    if (!has(state.topic)) state.topic = "all";
    filterButtons.forEach(button => { button.hidden = !has(button.dataset.topic); });
    const near = new Map();
    const pick = (needle, words) => {
      const whole = finder(needle), terms = words.map(word => ({ word, found: finder(word) }));
      return state.posts.filter(post => {
      const subjectMatches = state.topic === "all" || (post.topics || []).includes(state.topic);
      const kindMatches = state.category === "all" || post.category === state.category;
      const text = [post.title,post.description,post.source,post.book?.title,post.book?.imprint,extraWords(post),...(post.topics || []).map(t=>labels[t] || "")].join(" ").normalize("NFC").toLocaleLowerCase("ko-KR");
      if (!subjectMatches || !kindMatches) return false;
      // 「부모를 위한 글」은 모든 글에 붙는 이름이라, 낱말이 아니라 찾은 말 전체가 맞을 때만 센다
      if (!needle || whole(text) || whole(kindLabel(post.category))) { near.set(post, 2); return true; }
      if (terms.every(term => term.found(text))) { near.set(post, 1); return true; }
      const body = bodies?.[post.id] || "";
      return terms.every(({ word, found }) => word.length > 1 && (body.includes(word) || found(text)));
      });
    };
    const typed = said.trim().split(/\s+/).filter(Boolean);
    let filtered = pick(needle, typed.map(squeeze)), instead = "";
    if (needle && !filtered.length) {
      const words = ALIKE[needle] ? [ALIKE[needle]] : typed.map(word => ALIKE[squeeze(word)] || word);
      if (words.join(" ") !== typed.join(" ")) filtered = pick(squeeze(words.join(" ")), words.map(squeeze));
      // 붙여 쓴 말은 두 낱말로 나눠 본다. 나눌 곳이 여럿이면 글이 가장 많이 나오는 쪽을 쓴다.
      if (!filtered.length && typed.length === 1) for (let i = 2; i <= typed[0].length - 2; i++) {
        const cut = [typed[0].slice(0, i), typed[0].slice(i)], found = pick(squeeze(cut.join(" ")), cut.map(squeeze));
        if (found.length > filtered.length) { filtered = found; words.splice(0, words.length, ...cut); }
      }
      if (filtered.length) instead = words.join(" ");
    }
    if (needle && !filtered.length && (typing || (asked && !bodies))) {
      clearButton.hidden = false;
      if (!typing) count.textContent = "찾고 있습니다";
      waiting = setTimeout(render, 500);
      return;
    }
    // 찾은 말이 그대로 있는 글, 제목이나 소개에 낱말이 있는 글, 본문에만 있는 글의 차례로 둔다
    if (needle) filtered.sort((a, b) => (near.get(b) || 0) - (near.get(a) || 0));
    // 처음에 조건이 없으면 화면에 이미 있는 목록을 그대로 쓴다. 지웠다 다시 그리면 그 사이에 누른 글이 사라진다.
    const keep = first === true && state.limit === 12 && !needle && state.topic === "all" && state.category === "all";
    if (keep) results.querySelectorAll("[data-post][hidden]").forEach(item => item.remove());
    else results.replaceChildren();
    // 찾거나 주제를 고르지 않았으면 부모를 위한 글은 잡지식 배치로 보여 준다.
    const browse = Boolean(magazine) && !needle && state.topic === "all" && state.category !== "excerpt";
    if (magazine) magazine.hidden = !browse;
    // 책에서 꺼낸 글을 먼저 모두 보여 주고, 찾거나 고른 부모를 위한 글은 12편씩 보여 준다.
    let shown = 0, listed = 0;
    for (const [category, label] of groups) {
      const posts = filtered.filter(post => post.category === category);
      if (!posts.length) continue;
      if (browse && category === "psychology") { shown += posts.length; listed += posts.length; continue; }
      if (keep) {
        shown += category === "excerpt" ? posts.length : Math.min(posts.length, state.limit);
        listed += posts.length;
        continue;
      }
      const heading = document.createElement("h2");
      heading.className = "reading-group";
      heading.dataset.group = category;
      const total = document.createElement("span");
      total.textContent = posts.length + "편";
      heading.append(label + " ", total);
      results.append(heading);
      const visible = category === "excerpt" ? posts : posts.slice(0, state.limit);
      const nodes = visible.map(createPost).filter(Boolean);
      results.append(...nodes);
      shown += visible.length;
      listed += posts.length;
    }
    if (!filtered.length) {
      const empty=document.createElement("div");
      empty.className="empty-state";
      const words=document.createElement("p");
      words.textContent="조건에 맞는 글이 없습니다. 아래 낱말로 찾아보시거나 조건을 지워 주세요.";
      const tries=document.createElement("div");
      tries.className="empty-tries";
      ["사춘기","스마트폰","숙제","난임"].forEach(word=>{
        const button=document.createElement("button");
        button.type="button";
        button.className="button";
        button.textContent=word;
        button.addEventListener("click",()=>{Object.assign(state,{query:word,topic:"all",category:"all",limit:12});searchInput.value=word;searchInput.focus({preventScroll:true});takeWords();render();});
        tries.append(button);
      });
      const reset=document.createElement("button");
      reset.type="button";
      reset.className="button";
      reset.textContent="조건 지우기";
      reset.addEventListener("click",resetFilters);
      empty.append(words,tries,reset);
      results.append(empty);
    }
    clearButton.hidden = !state.query;
    searchInput.closest(".reading-tools").toggleAttribute("data-asking", Boolean(needle) && state.topic === "all");
    const hasFilters = Boolean(needle || state.topic !== "all" || state.category !== "all");
    const sound = (instead.charCodeAt(instead.length - 1) - 0xAC00) % 28;
    count.textContent = (instead ? `「${said.trim()}」 대신 「${instead}」${sound > 0 && sound !== 8 ? "으로" : "로"} 찾은 글 ` : hasFilters ? "고른 글 " : "전체 ") + listed + "편";
    more.hidden = shown >= listed;
    more.textContent = "글 더 보기, " + listed + "편 중 " + shown + "편";
    kindButtons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.kind===state.category)));
    filterButtons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.topic===state.topic)));
    saveFilters();
  }
  // 휴대폰은 자판이 화면 절반을 가린다. 글자를 치면 찾기 칸을 맨 위로 올려 찾은 글이 자판 위에 보이게 한다
  const tools = searchInput.closest(".reading-tools");
  const touch = matchMedia("(pointer: coarse)").matches;
  searchInput.addEventListener("input",()=>{
    takeWords();state.query=searchInput.value;state.limit=12;render(false, true);
    if (touch && state.query && tools.getBoundingClientRect().top > 24) scrollTo({ top: tools.getBoundingClientRect().top + scrollY - 8, behavior: "instant" });
  });
  // 자판의 「검색」을 누르면 자판을 내린다
  searchInput.addEventListener("keydown", (event) => { if (touch && event.key === "Enter") searchInput.blur(); });
  clearButton.addEventListener("click",()=>{searchInput.value="";state.query="";state.limit=12;searchInput.focus();render();});
  kindButtons.forEach(button=>button.addEventListener("click",()=>{state.category=button.dataset.kind;state.limit=12;render();}));
  filterButtons.forEach(button=>button.addEventListener("click",()=>{state.topic=button.dataset.topic;state.limit=12;render();}));
  more.addEventListener("click",()=>{
    const before = results.querySelectorAll(".reading-item").length;
    state.limit += 12;
    render();
    results.querySelectorAll(".reading-item")[before]?.focus({ preventScroll: true });
  });
  searchInput.addEventListener("focus", takeWords);
  if (state.query) takeWords();
  const goSearch = () => searchInput.focus();
  document.querySelector(".site-find")?.addEventListener("click", (event) => { event.preventDefault(); goSearch(); });
  if (location.hash === "#reading-search") goSearch();
  render(true);
})();

// 맨 위 메뉴를 손가락으로 밀어 넘긴다. 감정갈피 앱(useTabSwipe)과 같은 방식이다.
// 메뉴 화면 5개와 첫 화면: 본문을 왼쪽으로 밀면 다음 메뉴, 오른쪽으로 밀면 앞 메뉴. 메뉴 줄 위에서는 손가락이 가는 쪽으로 간다.
// 글과 책 화면처럼 메뉴 안쪽 화면에서는 읽다가 넘어가지 않게 메뉴 줄 위에서만 된다.
(() => {
  const nav = document.querySelector(".site-header .site-menu");
  const home = document.querySelector(".site-header .wordmark");
  if (!nav || !home) return;
  const root = document.documentElement, head = document.querySelector("[data-site-header]");
  const tabs = [home, ...nav.querySelectorAll("a")];
  const plain = (path) => decodeURIComponent(path).replace(/(?:index)?\.html$/, "").replace(/(.)\/$/, "$1");
  const here = plain(location.pathname);
  const exact = tabs.findIndex((tab) => plain(tab.pathname) === here);
  const index = exact >= 0 ? exact : tabs.findIndex((tab) => tab.getAttribute("aria-current") === "page");
  if (index < 0) return;
  if (exact >= 0) root.dataset.swipe = "";
  const line = index > 0 ? tabs[index] : null;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const EDGE = 24, FAR = 64, BAR_FAR = 28;
  // 본문까지 듣는 것은 메뉴 화면뿐이다. 글 화면에서는 메뉴 줄만 듣는다.
  const ground = exact >= 0 ? document : nav;
  let from = null, leaving = 0;

  const slide = (x, y = 0, grow = 0) => {
    if (!line) return;
    line.style.setProperty("--tab-x", x + "px");
    line.style.setProperty("--tab-y", y + "px");
    line.style.setProperty("--tab-grow", grow + "px");
  };
  const settle = () => { delete nav.dataset.drag; slide(0); };
  const reset = () => {
    clearTimeout(leaving);
    leaving = 0; from = null;
    settle();
    for (const tab of tabs) delete tab.dataset.next;
  };
  // 옆으로 넘기는 줄(책 미리보기, 표) 안에서는 그 줄이 움직인다
  const scrollsSideways = (node) => {
    for (let el = node; el && el !== document.body; el = el.parentElement) {
      if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  };
  const refused = (node, x, bar) => {
    if (!(node instanceof Element) || leaving || (window.visualViewport?.scale || 1) > 1.01) return true;
    if (document.querySelector('dialog[open], [aria-modal="true"]')) return true;
    if (bar) return nav.scrollWidth > nav.clientWidth + 1;
    if (exact < 0 || head?.contains(node) || x < EDGE || x > innerWidth - EDGE) return true;
    if (node.closest('input, textarea, select, [contenteditable="true"], [data-book-rotator], [data-no-swipe]')) return true;
    return !!String(getSelection() || "") || scrollsSideways(node);
  };
  const go = (step) => {
    const target = tabs[index + step];
    if (!target) return;
    if (line && target !== home) {
      slide(target.offsetLeft - line.offsetLeft, target.offsetTop - line.offsetTop, target.offsetWidth - line.offsetWidth);
    } else if (target !== home) {
      target.dataset.next = "";
    }
    leaving = setTimeout(reset, 4000);
    target.click();
  };

  ground.addEventListener("touchstart", (event) => {
    if (from) settle();
    from = null;
    if (event.touches.length !== 1) return;
    const touch = event.touches[0], bar = nav.contains(event.target);
    if (refused(event.target, touch.clientX, bar)) return;
    from = { x: touch.clientX, y: touch.clientY, bar, sideways: null };
  }, { passive: true });

  ground.addEventListener("touchmove", (event) => {
    if (!from) return;
    if (event.touches.length !== 1) { from = null; settle(); return; }
    const dx = event.touches[0].clientX - from.x, dy = event.touches[0].clientY - from.y;
    // 위아래로 먼저 움직였으면 스크롤이다. 그 뒤 옆으로 틀어도 넘기지 않는다.
    if (from.sideways === null && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
      from.sideways = Math.abs(dx) > Math.abs(dy) * 1.15;
      if (!from.sideways) { from = null; return; }
      // 읽느라 머리글이 숨어 있으면 불러서 밑줄이 움직이는 것을 보여 준다
      if (head && (root.dataset.head === "away" || head.getBoundingClientRect().bottom < 1)) root.dataset.head = "near";
    }
    // 옆으로 미는 힘이 크롬에 남으면 다음 화면의 첫 누르기가 「멈춤」으로 쓰여 사라진다(12-25 실측 6번 중 6번)
    if (event.cancelable) event.preventDefault();
    if (still.matches) return;
    const pull = from.bar ? dx : -dx;
    const room = tabs[index + (pull > 0 ? 1 : -1)] ? 22 : 7;
    nav.dataset.drag = "";
    slide(Math.round(room * Math.tanh(pull / 85) * 10) / 10);
  }, { passive: false });

  ground.addEventListener("touchend", (event) => {
    const start = from, touch = event.changedTouches[0];
    from = null;
    if (!start?.sideways || !touch) return;
    settle();
    const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
    const enough = start.bar ? Math.abs(dx) >= BAR_FAR && Math.abs(dx) >= Math.abs(dy) * 1.4
      : Math.abs(dx) >= FAR && Math.abs(dx) >= Math.abs(dy) * 1.5;
    if (!enough || String(getSelection() || "")) return;
    go((dx > 0) === start.bar ? 1 : -1);
  }, { passive: true });
  ground.addEventListener("touchcancel", () => { if (from) settle(); from = null; }, { passive: true });
  // 뒤로 가서 다시 볼 때 밑줄이 옮겨 간 채로 남지 않게 한다
  addEventListener("pagehide", reset);
  addEventListener("pageshow", (event) => { if (event.persisted) reset(); });
})();

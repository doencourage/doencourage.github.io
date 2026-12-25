(function () {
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
    let current = -1;
    let anchor = 0;
    let width = pages[0].offsetWidth;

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
      slide(place(starts[index]));
    }));
    const turn = (way) => {
      const sheets = pages.filter((item) => innerWidth <= 900 || !item.classList.contains("facing")).map(place);
      const next = way > 0 ? sheets.find((left) => left > 8) : sheets.filter((left) => left < -8).pop();
      if (next !== undefined) slide(next);
    };
    buttons.forEach((button) => button.addEventListener("click", () => turn(Number(button.dataset.peekMove))));
    view.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      turn(event.key === "ArrowRight" ? 1 : -1);
    });
    let waiting = false;
    view.addEventListener("scroll", () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        if (pages[0].offsetWidth === width) anchor = Math.max(0, pages.findIndex((item) => place(item) > -item.offsetWidth / 2));
        update();
      });
    }, { passive: true });
    // 창 크기가 바뀌어 쪽이 커지거나 작아져도 보던 쪽을 그대로 둔다
    window.addEventListener("resize", () => {
      if (pages[0].offsetWidth !== width) {
        width = pages[0].offsetWidth;
        view.scrollBy({ left: place(pages[anchor]), behavior: "instant" });
      }
      update();
    });
    move.hidden = false;
    update();
  });

  document.querySelectorAll("[data-copy-text], [data-copy-source]").forEach((button) => {
    button.addEventListener("click", async () => {
      const sourceId = button.dataset.copySource;
      const source = sourceId ? document.getElementById(sourceId) : null;
      const value = button.dataset.copyText || source?.textContent?.trim() || "";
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

  const results = document.querySelector("[data-reading-results]");
  if (!results) return;
  const searchInput = document.querySelector("[data-reading-search]");
  const clearButton = document.querySelector("[data-search-clear]");
  const filterButtons = [...document.querySelectorAll("button[data-topic]")];
  const kindButtons = [...document.querySelectorAll("button[data-kind]")];
  const count = document.querySelector("[data-reading-count]");
  const error = document.querySelector("[data-reading-error]");
  const more = document.querySelector("[data-reading-more]");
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
    query:params.get("q") || "", limit:12};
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
    fillHeading(title, post.title);
    const description = document.createElement("p");
    description.textContent = lead(post.description);
    link.append(meta, title, description);
    return link;
  }
  function saveFilters() {
    const url = new URL(location.href);
    for (const [key,value] of [["q",state.query.trim()],["topic",state.topic],["kind",state.category]]) {
      if (!value || value === "all") url.searchParams.delete(key);
      else url.searchParams.set(key,value);
    }
    if (legacyTopics[url.hash.slice(1)]) url.hash = "";
    history.replaceState(null,"",url);
  }
  // 띄어쓰기가 달라도 찾는다. 에세이 글에는 소개에 없는 핵심 낱말을 더해 둔다
  const squeeze = (text) => text.normalize("NFC").toLocaleLowerCase("ko-KR").replace(/\s+/g, "");
  const extraWords = (post) => post.url.startsWith("/books/becoming-a-dad/") ? "난임 시험관 시술 임신 남편 난임 일기" : "";
  function resetFilters() {
    searchInput.value = "";
    Object.assign(state, { query: "", topic: "all", category: "all", limit: 12 });
    render();
    searchInput.focus();
  }
  function render() {
    const needle = squeeze(state.query);
    const inKind = state.posts.filter(post => state.category === "all" || post.category === state.category);
    const has = topic => topic === "all" || inKind.some(post => (post.topics || []).includes(topic));
    if (!has(state.topic)) state.topic = "all";
    filterButtons.forEach(button => { button.hidden = !has(button.dataset.topic); });
    const filtered = state.posts.filter(post => {
      const subjectMatches = state.topic === "all" || (post.topics || []).includes(state.topic);
      const kindMatches = state.category === "all" || post.category === state.category;
      const text = squeeze([post.title,post.description,post.source,post.book?.title,post.book?.imprint,kindLabel(post.category),extraWords(post),...(post.topics || []).map(t=>labels[t] || "")].join(" "));
      return subjectMatches && kindMatches && (!needle || text.includes(needle));
    });
    results.replaceChildren();
    // 책에서 꺼낸 글을 먼저 모두 보여 주고, 부모를 위한 글은 12편씩 보여 준다.
    let shown = 0, listed = 0;
    for (const [category, label] of groups) {
      const posts = filtered.filter(post => post.category === category);
      if (!posts.length) continue;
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
      words.textContent="조건에 맞는 글이 없습니다. 다른 낱말로 찾아보시거나 조건을 지워 주세요.";
      const reset=document.createElement("button");
      reset.type="button";
      reset.className="button";
      reset.textContent="조건 지우기";
      reset.addEventListener("click",resetFilters);
      empty.append(words,reset);
      results.append(empty);
    }
    clearButton.hidden = !state.query;
    const hasFilters = Boolean(needle || state.topic !== "all" || state.category !== "all");
    count.textContent = (hasFilters ? "고른 글 " : "전체 ") + listed + "편";
    more.hidden = shown >= listed;
    more.textContent = "글 더 보기, " + listed + "편 중 " + shown + "편";
    kindButtons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.kind===state.category)));
    filterButtons.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.topic===state.topic)));
    saveFilters();
  }
  searchInput.addEventListener("input",()=>{state.query=searchInput.value;state.limit=12;render();});
  clearButton.addEventListener("click",()=>{searchInput.value="";state.query="";state.limit=12;searchInput.focus();render();});
  kindButtons.forEach(button=>button.addEventListener("click",()=>{state.category=button.dataset.kind;state.limit=12;render();}));
  filterButtons.forEach(button=>button.addEventListener("click",()=>{state.topic=button.dataset.topic;state.limit=12;render();}));
  more.addEventListener("click",()=>{
    const before = results.querySelectorAll(".reading-item").length;
    state.limit += 12;
    render();
    results.querySelectorAll(".reading-item")[before]?.focus({ preventScroll: true });
  });
  function validPost(post) {
    return post && ["id","title","description","url","source","publishedAt"].every(key=>typeof post[key]==="string")
      && ["excerpt","psychology"].includes(post.category) && Array.isArray(post.topics)
      && post.topics.every(topic=>typeof topic==="string") && safeUrl(post.url)
      && (!post.book || (post.category === "excerpt" && typeof post.book.title === "string" && typeof post.book.imprint === "string"));
  }
  render();
  fetch("/reading-data.json",{headers:{Accept:"application/json"},cache:"no-store"})
    .then(response=>{if(!response.ok)throw Error("catalog unavailable");return response.json();})
    .then(payload=>{
      if(!payload || payload.version!==1 || !Array.isArray(payload.posts) || !payload.posts.every(validPost))throw Error("catalog invalid");
      state.posts=payload.posts;error.hidden=true;render();
    })
    .catch(()=>{error.hidden=false;error.textContent="최신 목록을 불러오지 못해 저장된 글 목록을 보여드립니다.";state.posts=staticPosts;render();});
})();

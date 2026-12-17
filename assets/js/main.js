/*=============== CHANGE BACKGROUND HEADER + ACTIVE LINK ===============*/
const header = document.getElementById("header");
const sections = document.querySelectorAll("section[id]");

// Cache each section's nav link once instead of querying on every scroll
const sectionLinks = [...sections]
  .map((section) => ({
    section,
    link: document.querySelector(`.nav__menu a[href*="${section.id}"]`),
  }))
  .filter(({ link }) => link);

function onScroll() {
  const scrollY = window.scrollY;

  // Add the scroll-header class once the page is scrolled 50px
  header?.classList.toggle("scroll-header", scrollY >= 50);

  // Highlight the nav link of the section currently in view
  sectionLinks.forEach(({ section, link }) => {
    const top = section.offsetTop - 58;
    link.classList.toggle(
      "active-link",
      scrollY > top && scrollY <= top + section.offsetHeight
    );
  });
}
window.addEventListener("scroll", onScroll, { passive: true });

/*=============== SERVICES MODAL ===============*/
const modalViews = document.querySelectorAll(".services__modal");

document.querySelectorAll(".services__button").forEach((button, i) => {
  button.addEventListener("click", () => {
    modalViews[i]?.classList.add("active-modal");
  });
});

document.querySelectorAll(".services__modal-close").forEach((close) => {
  close.addEventListener("click", () => {
    modalViews.forEach((view) => view.classList.remove("active-modal"));
  });
});

/*=============== MIXITUP FILTER PORTFOLIO ===============*/
if (typeof mixitup === "function" && document.querySelector(".work__container")) {
  mixitup(".work__container", {
    selectors: { target: ".work__card" },
    animation: { duration: 300 },
  });
}

/* Link active work */
const workLinks = document.querySelectorAll(".work__item");

workLinks.forEach((link) => {
  link.addEventListener("click", () => {
    workLinks.forEach((item) => item.classList.remove("active-work"));
    link.classList.add("active-work");
  });
});

/*=============== LIGHT DARK THEME ===============*/
const themeButton = document.getElementById("theme-button");

if (themeButton) {
  const lightTheme = "light-theme";
  const iconTheme = "bx-sun";

  // Same storage keys and values as before, so saved preferences keep working
  const getCurrentTheme = () =>
    document.body.classList.contains(lightTheme) ? "dark" : "light";
  const getCurrentIcon = () =>
    themeButton.classList.contains(iconTheme) ? "bx bx-moon" : "bx bx-sun";

  const selectedTheme = localStorage.getItem("selected-theme");
  const selectedIcon = localStorage.getItem("selected-icon");

  if (selectedTheme) {
    document.body.classList.toggle(lightTheme, selectedTheme === "dark");
    themeButton.classList.toggle(iconTheme, selectedIcon === "bx bx-moon");
  }

  themeButton.addEventListener("click", () => {
    document.body.classList.toggle(lightTheme);
    themeButton.classList.toggle(iconTheme);
    localStorage.setItem("selected-theme", getCurrentTheme());
    localStorage.setItem("selected-icon", getCurrentIcon());
  });
}

/*=============== SCROLL REVEAL ANIMATION ===============*/
if (typeof ScrollReveal === "function") {
  const sr = ScrollReveal({
    origin: "top",
    distance: "60px",
    duration: 1200,
    delay: 200,
    reset: true,
  });

  const soft = { delay: 100, scale: 0.9, distance: "30px" };

  sr.reveal(".nav__menu", {
    delay: 100,
    scale: 0.1,
    origin: "bottom",
    distance: "300px",
  });

  sr.reveal(".home__data");
  sr.reveal(".home__handle", { delay: 100 });
  sr.reveal(".home__social, .home__scroll", { delay: 100, origin: "bottom" });

  sr.reveal(".about__img", { ...soft, origin: "left" });
  sr.reveal(".about__data, .about__description, .about__button-contact", {
    ...soft,
    origin: "right",
  });

  sr.reveal(".skills__content", { ...soft, origin: "bottom" });
  sr.reveal(".services__title, .services__button", { ...soft, origin: "top" });
  sr.reveal(".work__card", { ...soft, origin: "bottom" });

  sr.reveal(".contact__info, .contact__title-info", { ...soft, origin: "left" });
  sr.reveal(".contact__form, .contact__title-form", { ...soft, origin: "right" });

  sr.reveal(".footer, .footer__container", { ...soft, origin: "bottom" });
}

/*=============== RAG CHATBOT ===============*/
(() => {
  const RAG_API = "https://prashant-ml-api.onrender.com/api/rag";

  const chatbot = document.getElementById("chatbot");
  const toggle = document.getElementById("chatbot-toggle");
  const closeBtn = document.getElementById("chatbot-close");
  const input = document.getElementById("chatbot-input");
  const sendButton = document.getElementById("chatbot-send");
  const messages = document.getElementById("chatbot-messages");
  const suggestions = document.getElementById("chatbot-suggestions");

  if (!chatbot || !toggle || !input || !sendButton || !messages) return;

  let isSending = false;
  // Rolling record of the chat so follow-up questions keep their context
  let conversationHistory = [];

  const scrollToBottom = () => {
    messages.scrollTop = messages.scrollHeight;
  };

  function setChatOpen(open) {
    chatbot.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", open);
    if (open) setTimeout(() => input.focus(), 300);
  }

  function addMessage(text, className) {
    const el = document.createElement("div");
    el.className = className;
    el.textContent = text;
    messages.appendChild(el);
    scrollToBottom();
    return el;
  }

  // Reveal an answer word by word at a natural, uneven typing speed,
  // with a brief pause after sentence-ending punctuation. The cursor
  // blinks while typing and is removed when the answer is finished.
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function typeAnswer(el, text) {
    if (reduceMotion || !text) {
      el.textContent = text;
      return Promise.resolve();
    }

    const words = text.split(/\s+/).filter(Boolean);
    const total = words.length;

    return new Promise((resolve) => {
      const cursor = document.createElement("span");
      cursor.className = "bot-message__cursor";
      cursor.textContent = "|";
      el.replaceChildren(cursor);

      let i = 0;
      (function next() {
        if (i >= total) {
          cursor.remove();
          el.textContent = words.join(" ");
          resolve();
          return;
        }

        // Rebuild the visible text so far, keeping the cursor at the end
        el.textContent = words.slice(0, i + 1).join(" ");
        el.appendChild(cursor);
        scrollToBottom();

        const word = words[i];
        i += 1;

        // Longer words type slightly slower; pauses after sentence ends
        let delay = 45 + Math.random() * 55 + word.length * 4;
        if (/[.!?]$/.test(word)) delay += 320;
        else if (/[,;:]$/.test(word)) delay += 110;

        // Very long answers finish a bit quicker so they don't feel endless
        if (total > 80) delay *= 0.6;
        else if (total > 45) delay *= 0.8;

        setTimeout(next, delay);
      })();
    });
  }

  async function sendMessage(text) {
    const question = (text ?? input.value).trim();
    if (!question || isSending) return;

    isSending = true;
    sendButton.disabled = true;
    suggestions?.classList.add("is-hidden");

    // Add user message to conversation history
    conversationHistory.push({ role: "user", content: question });

    addMessage(question, "user-message");
    input.value = "";

    // Typing indicator
    const thinking = addMessage("", "bot-message bot-message--typing");
    thinking.innerHTML = "<span></span><span></span><span></span>";

    try {
      const response = await fetch(RAG_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: conversationHistory }),
      });
      const data = await response.json();

      thinking.classList.remove("bot-message--typing");
      await typeAnswer(
        thinking,
        data.answer || data.error || "Hmm, I couldn't find an answer to that."
      );

      // Update conversation history with the assistant's response
      conversationHistory.push({ role: "assistant", content: data.answer || data.error || "Hmm, I couldn't find an answer to that." });
    } catch (error) {
      console.error(error);
      thinking.classList.remove("bot-message--typing");
      thinking.textContent = "Sorry, my brain is currently offline 🧠";
    } finally {
      isSending = false;
      sendButton.disabled = false;
      scrollToBottom();
      input.focus();
    }
  }

  toggle.addEventListener("click", () =>
    setChatOpen(!chatbot.classList.contains("is-open"))
  );
  closeBtn?.addEventListener("click", () => setChatOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setChatOpen(false);
  });

  sendButton.addEventListener("click", () => sendMessage());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendMessage();
  });

  suggestions?.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => sendMessage(btn.dataset.q));
  });
})();

/*=============== EDUCATION TIMELINE ANIMATION ===============*/
(() => {
  const timeline = document.querySelector(".education__timeline");
  if (!timeline) return;

  const items = timeline.querySelectorAll(".education__item");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // No animation support or preference: show everything as-is
  if (reduceMotion || !("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }

  // The hidden start state in the CSS only exists once this class is set,
  // so the section is never invisible if JS fails to load.
  document.documentElement.classList.add("education-js");

  // Reveal each item when it scrolls into view
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.2, rootMargin: "0px 0px -8% 0px" }
  );
  items.forEach((item) => observer.observe(item));

  // Glowing line grows as you scroll through the section
  let ticking = false;

  const updateProgress = () => {
    const rect = timeline.getBoundingClientRect();
    const p = (window.innerHeight * 0.6 - rect.top) / rect.height;
    timeline.style.setProperty("--edu-p", Math.min(1, Math.max(0, p)).toFixed(3));
    ticking = false;
  };

  const requestUpdate = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateProgress);
    }
  };

  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate);
  updateProgress();
})();
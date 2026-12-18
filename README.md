<p>
  <img src="assets/icon.svg" width="64" height="64" alt="Pomofocus icon" />
</p>

# Pomofocus — Pomodoro Timer & Task Tracker

A clean, calm, zero-dependency Pomodoro timer and task tracker built with plain HTML, CSS, and vanilla JavaScript. Designed to work directly by opening `index.html` in any modern browser.

## Features

- **Pomodoro Timer**
  - **Focus**, **Short Break**, and **Long Break** modes (automatically cycles to Long Break after every 4 focus sessions).
  - Timestamp-accurate countdown (`Date.now()`) with a smooth SVG circular progress ring.
  - **Start / Pause / Reset / Skip** controls and live countdown in the browser tab title.
  - Inline quick-duration stepper and mode-specific preset chips, plus customizable durations, Web Audio chime, and optional browser notifications in Settings.
  - Keyboard shortcuts: `Space` to start/pause, `R` to reset.
- **Task Tracker**
  - Add tasks with estimated pomodoro counts (`Enter` to submit).
  - Double-click any task title to edit inline, mark complete, or delete.
  - Select a task as **Current Focus** to display it under the timer and automatically credit completed pomodoros.
  - Filter by **All / Active / Completed** and **Clear completed** tasks.
  - Daily stats strip with a **Daily goal** progress bar (`role="progressbar"`) tracking pomodoros completed today, tasks done, and total focus time.
- **Design & Accessibility**
  - Responsive two-column desktop layout that stacks cleanly on mobile.
  - Light and dark themes (defaults to system `prefers-color-scheme`) with 5 WCAG AA Focus accent colors (Coral, Orange, Green, Blue, Purple) and dedicated break colors.
  - Semantic HTML, `aria-live` timer announcements, visible `:focus-visible` outlines, and `prefers-reduced-motion` support.
  - All state persisted safely in `localStorage`.

## Run Locally

No build step or dependencies required:

1. Clone or download this repository.
2. Open `index.html` directly in your browser (or serve the folder with any static file server).

## Deploy on GitHub Pages

1. Push the repository to GitHub on the `main` branch.
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and **`/ (root)`**, then click **Save**.
4. Your site will be live at `https://<your-username>.github.io/<repo-name>/`.

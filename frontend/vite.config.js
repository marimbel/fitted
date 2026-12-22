import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

// Fitted is a "multi-page app" (MPA) as far as Vite is concerned.
// About, Contact, Inspiration, Privacy and Terms are traditional static HTML/CSS/JS pages, while
// App and Login are React single-page apps that each get their own HTML
// entry point. Vite lets us build all five pages together into one `dist`
// folder, which keeps deployment simple (see DockerContainer/).
export default defineConfig({
  plugins: [react()],
  // There is no landing page: the app itself is the front door, so the
  // dev server opens it directly (the Express server redirects "/" in production).
  server: { open: "/app.html" },
  build: {
    rollupOptions: {
      input: {
        about: resolve(__dirname, "about.html"),
        contact: resolve(__dirname, "contact.html"),
        app: resolve(__dirname, "app.html"),
        inspiration: resolve(__dirname, "inspiration.html"),
        login: resolve(__dirname, "login.html"),
        privacy: resolve(__dirname, "privacy.html"),
        terms: resolve(__dirname, "terms.html"),
      },
    },
  },
});

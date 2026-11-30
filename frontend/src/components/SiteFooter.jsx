/**
 * SiteFooter.jsx
 *
 * A slim footer for the React pages (the Fitting Room app and Login),
 * matching the HTML pages' footer: copyright plus links to the public
 * Privacy Policy and Terms of Service (privacy.html / terms.html), which
 * Google requires for apps that use Google sign-in.
 */
export default function SiteFooter() {
  return (
    <footer className="fitted-footer site-footer-slim">
      <div className="container-fitted">
        <div className="footer-meta">
          &copy; 2026 Fitted. · <a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms of Service</a>
        </div>
      </div>
    </footer>
  );
}

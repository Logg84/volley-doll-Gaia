# Camera runtime loading — CSP compatibility

## Problem
The MediaPipe CDN loader used `new Function(... import ...)` to bypass bundler analysis. This requires `unsafe-eval` in the page Content Security Policy and can block camera initialization on stricter deployments.

## Change
Use native dynamic `import()` with the webpack ignore hint so the CDN URL remains a runtime URL and is not bundled. This avoids eval-based code generation.

## Verification
CI must confirm TypeScript, unit/motion tests, production build and browser smoke test. Real camera permissions and MediaPipe CDN/WASM loading still require a physical HTTPS browser test.

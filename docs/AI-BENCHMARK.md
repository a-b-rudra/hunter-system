# Smart split device benchmark

## Status

The model download and inference runs were not executed as part of this release because they require an explicit user download of 491 MB to 1.1 GB. No model was downloaded during development. Do not treat the table below as a performance claim.

| Device / browser | Model | Download / load time | Tokens per second | `crossOriginIsolated` | Peak memory |
| --- | --- | --- | --- | --- | --- |
| Android Chrome | Not measured | Not measured | Not measured | Not measured | Not measured |
| iOS Safari | Not measured | Not measured | Not measured | Not measured | Not measured |
| Desktop Chrome | Not measured | Not measured | Not measured | Not measured | Not measured |

Use **Settings → Smart split → Try a sample goal** to record tokens/second and whether threads are active after opting in and downloading a model. Record browser/device, model, cold load time, and memory if the browser exposes it. Test airplane mode after the model has completed its first download.

## Implementation checks

- Runtime files are same-origin and included in the versioned service-worker cache; model weights are excluded.
- The Smart split model catalog uses explicit Hugging Face resolve URLs. The app CSP allows `connect-src` only for self, `huggingface.co`, and the verified `us.aws.cdn.hf.co` redirect host.
- The app does not download a model until the user confirms the model, size, license, battery/heat note, and local-only processing notice.
- The Pages deployment cannot set COOP/COEP headers. The existing service worker adds them to navigations; a controlling-page reload is needed before isolation takes effect. If isolation is unavailable, the unified wllama build uses one thread.
- Interrupted download resume, quota exhaustion, offline inference, iOS OPFS behavior, and peak memory still require manual device verification with an opted-in model.

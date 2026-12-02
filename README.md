# Photo Studio

A private library for product photos with AI editing: remove or replace backgrounds, erase and fill, upscale, expand, generate new images and edit many at once.

Inspired by pixelcut.ai

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Upload PNG, JPEG and WebP images, sort them into folders, rename, download and delete them.
- Remove a background, then put the cutout on white, a colour, another library image or a generated scene.
- Paint over part of an image to erase it or fill it from a prompt.
- Upscale an image 2× or 4×.
- Expand an image to 1:1, 4:5, 3:4, 9:16 or 16:9, or by padding chosen sides.
- Generate one to four images from a prompt and reuse past prompts.
- Run background removal, white backgrounds or 2× upscaling over many images or a folder and download the results as a zip.

Left out: accounts and sign-in, which your Gateway handles; mobile apps; video tools; brand kits and the chat assistant; plans and credits; the public API; shadows.

## Setup

```sh
pnpm install
pnpm dev          # run locally behind the dev Gateway
pnpm test         # unit tests
pnpm run deploy   # deploy to your Cloudflare account through your Gateway
```

The release checks in `checks/` run against a packaged release with the oss.new runtime.

No secrets or settings. Storage (D1, R2) and the job queue are created on deploy. The AI tools use the Gateway's Replicate capability: set the key once with `pnpm everyapp secret set REPLICATE_API_TOKEN` (from https://replicate.com/account/api-tokens). The library works without it.

## Limitations

- Every AI edit runs on your Replicate account and is billed there.
- The checks use a local stand-in for Replicate, so the real models' inputs and outputs were not exercised. A model that takes more than a minute fails unless the Gateway allows polling.
- Colour and white backgrounds are made in the Worker and need a PNG cutout; very large images can exceed the Worker's memory.
- Uploads are limited to 20 MB each, and a batch to 100 images.

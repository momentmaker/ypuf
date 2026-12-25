# Notice

ypuf is MIT licensed (see `LICENSE`). Parts of it come from, or follow, other open-source projects.

## pancakemaker

https://github.com/momentmaker/pancakemaker, MIT License, Copyright (c) 2025 momentmaker

`src/server/receipt-reader.ts` follows its instructions to Claude for reading a receipt, and the settings that did best in its test.

## OpenProperty

https://github.com/clawnify/OpenProperty, MIT License, Copyright (c) 2026 Clawnify

`src/shared/matching.ts` follows its way of matching bank payments to leases: who paid weighs more than how much, and a payer who was confirmed once is recognized the next time.

## PDF.js

https://github.com/mozilla/pdf.js, Apache License 2.0, Copyright Mozilla Foundation

Shows PDFs on the website. Some of its files go along as they are, under `/pdfjs/`: decoders for scans (OpenJPEG and JBIG2), and the Liberation and Foxit fonts for PDFs that leave out their own. Their licenses are beside them in the `pdfjs-dist` package.

## Fonts in the PDFs

`public/fonts/` has Hanken Grotesk (https://github.com/marcologous/hanken-grotesk, Copyright 2021 The Hanken Grotesk Project Authors) and Marcellus (https://github.com/google/fonts/tree/main/ofl/marcellus, Copyright (c) 2012, Brian J. Bonislawsky DBA Astigmatic). Both are under the SIL Open Font License 1.1, which is beside them.

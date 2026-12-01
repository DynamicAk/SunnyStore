# Requirements provenance

The frozen requirements are from the **Shopping App Requirements** chat, in the turn accepting development approach A. Its readable final specification is preserved in [frozen-requirements.md](frozen-requirements.md). The later requests retained the nine selected architecture sections, added the service setup guides, and asked for mobile sample screens. The recovered mobile screen descriptions cover guest welcome, catalogue, cart, checkout, staff login, dashboard, order review and product/inventory management.

The original downloadable technical-documentation PDFs and mockup images were referenced by the chat. The chat history returned an empty attachment list, and direct project-file access required a separate sign-in. The implementation uses the requirements and screen descriptions recovered from the chat. [Deployment and handover](handover.md) and [Pilot and acceptance](pilot.md) give the runnable V1 procedures.

Implementation details include server-side Firebase transactions, restricted real-time change markers, and an offline product index with 20-item render groups. Netlify publishes the generated static output from the public source tree.

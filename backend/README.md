# Zero Hunger — Backend API

Node.js + Express + JavaScript (ES Modules) + MongoDB (Mongoose) REST API for the Zero Hunger platform.

> **Structure only.** `app.js` and `server.js` contain a minimal Express app with a `GET /health` endpoint. All other files are placeholder stubs with clear `TODO:` comments. No business logic or database queries have been implemented yet.

---

## Tech Stack

- **Runtime:** Node.js (v18+)
- **Framework:** Express 4.x
- **Format:** JavaScript (ES Modules, `"type": "module"`)
- **Database:** MongoDB via Mongoose (driver ready)
- **CORS:** Configured for frontend (`:5173`) and admin (`:5174`)

---

## Directory Structure

```
backend/
├── src/
│   ├── app.js                     # Express app instance, middleware & router mounting
│   ├── server.js                  # Entry point — starts HTTP server on PORT
│   ├── config/
│   │   └── db.js                  # MongoDB / Mongoose connection stub
│   ├── controllers/
│   │   ├── adminController.js     # Admin stats & management handlers
│   │   ├── mealsController.js     # Meal CRUD handlers
│   │   ├── ordersController.js    # Order lifecycle handlers
│   │   ├── paymentsController.js  # Razorpay integration handlers
│   │   ├── ridersController.js    # Rider management handlers
│   │   └── trackingController.js  # Token tracking handlers
│   ├── middleware/
│   │   ├── errorHandler.js        # Global Express 4-param error handler
│   │   ├── rateLimit.js           # Rate limiter stub
│   │   └── validate.js            # Request validator stub
│   ├── models/
│   │   ├── schemas/
│   │   │   ├── deliverySchema.js  # Delivery Mongoose schema
│   │   │   ├── mealSchema.js      # Meal Mongoose schema
│   │   │   ├── orderSchema.js     # Order Mongoose schema
│   │   │   ├── riderSchema.js     # Rider Mongoose schema
│   │   │   └── tokenSchema.js     # Token Mongoose schema
│   │   ├── Delivery.js            # Delivery Mongoose model
│   │   ├── Meal.js                # Meal Mongoose model
│   │   ├── Order.js               # Order Mongoose model
│   │   ├── Rider.js               # Rider Mongoose model
│   │   └── Token.js               # Token Mongoose model
│   ├── routes/
│   │   ├── admin.js               # Admin-only endpoints
│   │   ├── meals.js               # Catalogue endpoints
│   │   ├── orders.js              # Order endpoints
│   │   ├── payments.js            # Payment endpoints
│   │   ├── riders.js              # Rider endpoints
│   │   └── tracking.js            # Real-time tracking endpoints
│   ├── services/
│   │   ├── notificationService.js # SMS / Push / Email notifications stub
│   │   ├── paymentService.js      # Razorpay payment service stub
│   │   ├── pricingService.js      # Pricing / tax / donation calculation stub
│   │   └── tokenService.js        # Token generation & management stub
│   ├── sockets/
│   │   └── tracking.js            # Socket.io real-time location handler stub
│   ├── utils/
│   │   └── index.js               # Shared backend helper utilities stub
│   └── validators/
│       └── index.js               # Request payload schemas stub
├── .env                           # Environment configuration
├── .gitignore
├── Dockerfile                     # Container image setup
├── package.json
└── README.md
```

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Start development server with live reload (native node --watch)
npm run dev
# Server running on http://localhost:5000
# Health check: http://localhost:5000/health
```

## Reverse geocoding

Reverse geocoding uses Photon by default. To use Google Geocoding API results,
set `GEOCODER_PROVIDER=google` and `GOOGLE_GEOCODING_API_KEY` in the backend
environment. Enable the Geocoding API and billing for that key, keep it
server-side, and restart the backend after configuring it. The API response
and saved address schema do not change.

## Unified Authentication

Admin, kitchen, rider, and customer accounts use the shared `users` collection
and `authToken` cookie. Configure `JWT_SECRET` and `CODE_SECRET` with at least
32 characters each. `MAIL_USER` and `MAIL_APP_PASSWORD` are needed to deliver
email verification and password-reset codes; the server warns when either is
missing.

## Payment receipts

After Razorpay confirms a captured payment, the backend saves one receipt number
on its payment record and emails an HTML receipt to the customer's account
email. Email delivery failure does not undo a successful payment. The payment
response includes `receiptEmail.emailStatus` (`sent`, `failed`, or `sending`);
email is sent automatically after successful payment verification. Customers
can view the receipt through the authenticated receipt endpoint.

Enable Razorpay automatic capture. Payments that are only `authorized` are not
treated as paid and do not receive a receipt.

The organization email, phone, and website are defined in the receipt service.
The organization name and address can optionally be configured in the backend
environment. The frontend can use its existing logo asset when rendering the
receipt.

```env
ORG_NAME=Zero Hunger Initiative
ORG_ADDRESS=
```

Customer receipt endpoints use the authenticated customer's account:

- `GET /api/orders/getReceipt/:orderNumber` returns JSON for the manual receipt
  page. It returns 404 for unpaid orders or orders owned by someone else.

The receipt data includes organization details, receipt and order numbers,
payment date/method/reference, saved item names and prices, subtotal, total,
amount in words, sponsored meal count, and `barcodeValue` (the receipt number).
The frontend can render the barcode and print/save the receipt. This endpoint
does not return a PDF. The delivery address is omitted because orders currently
reference an editable saved address rather than storing an order-time copy.

Example `data` returned by `GET /api/orders/getReceipt/:orderNumber`:

```json
{
  "receiptNumber": "ZH-RCT-91A4F07C3B22",
  "barcodeValue": "ZH-RCT-91A4F07C3B22",
  "orderNumber": "ZH-ORD-A5HH9Y",
  "status": "paid",
  "currency": "INR",
  "paidAt": "2026-12-07T10:12:13.000Z",
  "paidAtDisplay": "07/12/2026, 03:42:13 pm",
  "customerName": "Customer Name",
  "paymentMethod": "upi",
  "transactionReference": "pay_example",
  "items": [
    {
      "productName": "Vegetable Meal",
      "quantity": 2,
      "unitPriceInr": 125,
      "lineTotalInr": 250
    }
  ],
  "subtotalInr": 250,
  "totalAmountInr": 250,
  "amountInWords": "Rupees Two Hundred Fifty Only",
  "sponsoredMealsCount": 2,
  "thankYouMessage": "Thank you! We hope to see you again.",
  "receiptEmailStatus": "sent"
}
```

The current payment confirmation depends on the Checkout verification request.
Until a Razorpay webhook is added, a customer who closes the browser before
verification may need payment reconciliation before a receipt can be issued.

Before deploying the unified account model, back up the database and run the
migration against a database copy first (from the `backend` directory):

```bash
node scripts/migrateToUsers.js
```

The migration copies accounts from `admins`, `kitchens`, `riders`, and
`customers` into `users`, preserves each `_id`, and leaves the old collections
untouched. It is safe to rerun. Conflicting email addresses or phone numbers
must be resolved before the unique indexes can be created.

`POST /api/auth/login` accepts the following body and returns the account's
`roles` in `data.user`. The former email-key body is also accepted for
compatibility:

```json
{ "identifier": "email-or-phone", "password": "..." }
```

Customer registration uses `/api/auth/register` and email-code verification;
rider registration uses `/api/riders/register`, then the same verification
endpoints, followed by admin approval. Rider login, logout, and profile routes
have moved to the shared `/api/auth` endpoints. Authenticated browser requests
must include cookies (`credentials: 'include'`).

---

## Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `node --watch src/server.js` | Starts server with live auto-restart on file change |
| `npm start` | `node src/server.js` | Production server start |

---

## Ports Reference

| Project | Port | URL |
|---|---|---|
| Customer frontend | 5173 | http://localhost:5173 |
| Admin dashboard | 5174 | http://localhost:5174 |
| **Backend API** | **5000** | **http://localhost:5000** |

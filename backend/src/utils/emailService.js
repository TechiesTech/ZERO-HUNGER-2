import transporter from '../config/nodeMailer.js';

// Change these three to match your UI theme
const BRAND = '#2b8a3e';
const BRAND_DARK = '#2e7d32';
const BRAND_LIGHT = '#e8f5e9';

const CONTENT = {
    signup: {
        subject: 'Verify your email',
        title: 'Verify your email',
        message: 'Thanks for joining Zero Hunger. Enter this code to verify your email and start making a difference.',
    },
    resetPassword: {
        subject: 'Reset your password',
        title: 'Reset your password',
        message: 'We received a request to reset your password. Enter this code to choose a new one.',
    },
};

const buildHtml = ({ title, message, code }) => `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0; padding:0; background:#f4f6f5; font-family:Arial, Helvetica, sans-serif;">
    <div style="display:none; max-height:0; overflow:hidden; opacity:0;">
        Your Zero Hunger code is ${code}. It expires in 10 minutes.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5; padding:24px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px; background:#ffffff; border-radius:12px; overflow:hidden; border:1px solid #e3e8e5;">
                    <tr>
                        <td align="center" style="background:${BRAND}; padding:28px 20px;">
                            <div style="font-size:24px; font-weight:bold; color:#ffffff;">Zero Hunger</div>
                            <div style="font-size:13px; color:#d8f0de; margin-top:4px;">Every meal you buy feeds a child</div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:32px 28px 8px;">
                            <h1 style="margin:0 0 12px; font-size:22px; color:#1f2d24; text-align:center;">${title}</h1>
                            <p style="margin:0; font-size:15px; line-height:1.6; color:#4a5a50; text-align:center;">${message}</p>
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="padding:24px 28px 8px;">
                            <div style="background:${BRAND_LIGHT}; border:2px dashed ${BRAND}; border-radius:10px; padding:18px 12px;">
                                <div style="font-size:12px; color:${BRAND_DARK}; text-transform:uppercase; letter-spacing:1.5px; margin-bottom:8px;">Your code</div>
                                <div style="font-size:34px; font-weight:bold; letter-spacing:4px; color:${BRAND_DARK}; font-family:'Courier New', monospace;">${code}</div>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="padding:16px 28px 28px;">
                            <p style="margin:0; font-size:14px; color:#4a5a50;">This code expires in <strong>10 minutes</strong>.</p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:0 28px 28px;">
                            <div style="background:#fafbfa; border-left:4px solid ${BRAND}; padding:12px 14px; border-radius:4px;">
                                <p style="margin:0; font-size:13px; line-height:1.5; color:#5d6d63;">
                                    Never share this code with anyone. Zero Hunger will never ask you for it.
                                    If you did not request this, you can safely ignore this email.
                                </p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td align="center" style="background:#f4f6f5; padding:18px 20px; border-top:1px solid #e3e8e5;">
                            <p style="margin:0; font-size:12px; color:#8a9a90;">&copy; ${new Date().getFullYear()} Zero Hunger. All rights reserved.</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;

export const sendCodeEmail = async ({ to, code, purpose }) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log(`\n========================================`);
        console.log(`[ZeroHunger Email OTP] To: ${to}`);
        console.log(`[ZeroHunger Email OTP] Purpose: ${purpose}`);
        console.log(`[ZeroHunger Email OTP] Code: ${code}`);
        console.log(`========================================\n`);
    }

    const content = CONTENT[purpose];

    return transporter.sendMail({
        from: `"Zero Hunger" <${process.env.MAIL_USER}>`,
        to,
        subject: `Zero Hunger: ${content.subject}`,
        text: `${content.title}\n\nYour code is ${code}. It expires in 10 minutes.\n\nNever share this code. If you did not request this, ignore this email.`,
        html: buildHtml({ ...content, code }),
    });
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
}[character]));

const formatRupees = (amount) => `Rs. ${Number(amount).toLocaleString('en-IN')}`;

const buildReceiptEmail = (receipt) => {
    const itemRows = receipt.items.map((item) => `
        <tr>
            <td style="padding:8px;border-bottom:1px solid #e3e8e5;">${escapeHtml(item.productName)}</td>
            <td style="padding:8px;border-bottom:1px solid #e3e8e5;text-align:center;">${item.quantity}</td>
            <td style="padding:8px;border-bottom:1px solid #e3e8e5;text-align:right;">${formatRupees(item.unitPriceInr)}</td>
            <td style="padding:8px;border-bottom:1px solid #e3e8e5;text-align:right;">${formatRupees(item.lineTotalInr)}</td>
        </tr>`).join('');
    const orgLines = [
        receipt.organization.address,
        receipt.organization.phone,
        receipt.organization.email,
        receipt.organization.website,
    ].filter(Boolean).map(escapeHtml).join(' · ');
    const reference = receipt.transactionReference
        ? `<p style="margin:6px 0;color:#526158;font-size:13px;">Payment reference: ${escapeHtml(receipt.transactionReference)}</p>`
        : '';
    const organizationDetails = orgLines
        ? `<p style="margin:6px 0;color:#e8f5e9;font-size:12px;">${orgLines}</p>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px 12px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1f2d24;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#fff;border:1px solid #e3e8e5;border-radius:12px;overflow:hidden;">
      <tr><td style="background:${BRAND};padding:24px;text-align:center;color:#fff;">
        <strong style="font-size:22px;">${escapeHtml(receipt.organization.name)}</strong>
        ${organizationDetails}
      </td></tr>
      <tr><td style="padding:24px;">
        <h1 style="margin:0 0 16px;font-size:22px;text-align:center;">Payment Receipt</h1>
        <p style="margin:6px 0;">Receipt number: <strong>${escapeHtml(receipt.receiptNumber)}</strong></p>
        <p style="margin:6px 0;">Order number: <strong>${escapeHtml(receipt.orderNumber)}</strong></p>
        <p style="margin:6px 0;">Paid on: ${escapeHtml(receipt.paidAtDisplay)} IST</p>
        <p style="margin:6px 0;">Customer: ${escapeHtml(receipt.customerName)}</p>
        <p style="margin:6px 0;">Payment method: ${escapeHtml(receipt.paymentMethod)}</p>
        ${reference}
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;border-collapse:collapse;font-size:13px;">
          <thead><tr style="background:#e8f5e9;text-align:left;">
            <th style="padding:8px;">Meal</th><th style="padding:8px;text-align:center;">Qty</th>
            <th style="padding:8px;text-align:right;">Price</th><th style="padding:8px;text-align:right;">Total</th>
          </tr></thead>
          <tbody>${itemRows}</tbody>
        </table>
        <p style="margin:18px 0 4px;text-align:right;">Subtotal: <strong>${formatRupees(receipt.subtotalInr)}</strong></p>
        <p style="margin:4px 0;text-align:right;font-size:18px;">Total paid: <strong>${formatRupees(receipt.totalAmountInr)}</strong></p>
        <p style="margin:8px 0;text-align:right;color:#526158;font-size:13px;">${escapeHtml(receipt.amountInWords)}</p>
        <p style="margin:18px 0 0;text-align:center;color:#526158;font-size:13px;">${receipt.sponsoredMealsCount} meals sponsored.</p>
        <p style="margin:16px 0 0;text-align:center;color:#76827a;font-size:11px;">This is a payment receipt, not a tax invoice.</p>
        <p style="border-top:1px dashed #b5b5b5;margin:24px 0 0;padding-top:14px;text-align:center;color:#999;font-family:'Courier New',monospace;font-size:13px;">${escapeHtml(receipt.thankYouMessage)}</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;
};

export const sendReceiptEmail = async ({ to, receipt }) => {
    const itemText = receipt.items.map((item) =>
        `${item.productName} | Qty ${item.quantity} | ${formatRupees(item.unitPriceInr)} | ${formatRupees(item.lineTotalInr)}`
    );
    const text = [
        receipt.organization.name,
        receipt.organization.address,
        'Payment Receipt',
        `Receipt number: ${receipt.receiptNumber}`,
        `Order number: ${receipt.orderNumber}`,
        `Paid on: ${receipt.paidAtDisplay} IST`,
        `Customer: ${receipt.customerName}`,
        `Payment method: ${receipt.paymentMethod}`,
        receipt.transactionReference ? `Payment reference: ${receipt.transactionReference}` : '',
        '',
        ...itemText,
        `Subtotal: ${formatRupees(receipt.subtotalInr)}`,
        `Total paid: ${formatRupees(receipt.totalAmountInr)}`,
        receipt.amountInWords,
        `${receipt.sponsoredMealsCount} meals sponsored.`,
        'This is a payment receipt, not a tax invoice.',
        '',
        receipt.thankYouMessage,
    ].filter(Boolean).join('\n');

    return transporter.sendMail({
        from: `"${process.env.ORG_NAME || 'Zero Hunger Initiative'}" <${process.env.MAIL_USER}>`,
        to,
        subject: `Payment receipt ${receipt.receiptNumber}`,
        text,
        html: buildReceiptEmail(receipt),
    });
};
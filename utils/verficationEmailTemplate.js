
export const verificationEmailTemplate = ({ name, verificationUrl }) => {
  return {
    subject: "Verify Your FairConnect Account",

    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 25px; color: #333;">

        <h2 style="color: #1e40af;">Welcome to FairConnect!</h2>

        <p>Hello ${name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")},</p>

        <p>
          Thank you for registering with FairConnect.
          Please verify your email address
          by clicking the button below.
        </p>

        <div style="text-align: center; margin: 30px 0;">
          <a
            href="${verificationUrl}"
            style="
              background-color: #2563eb;
              color: white;
              padding: 14px 25px;
              text-decoration: none;
              border-radius: 6px;
              font-weight: bold;
            "
          >
            Verify My Email
          </a>
        </div>

        <p>This verification link expires in <strong>24 hours</strong>.</p>

        <p>If you did not create this account, you can ignore this email.</p>

        <hr />

        <p style="font-size: 12px; color: #777;">
          FairConnect | University of Lahore
        </p>

      </div>
    `,
  };
};

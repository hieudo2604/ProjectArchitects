require("dotenv").config();
const nodemailer = require("nodemailer");
const { initializeApp, getApps, applicationDefault } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

if (!getApps().length) initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const mailer = nodemailer.createTransport({
  service: "gmail",
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_APP_PASSWORD },
});

const DAY = 24 * 60 * 60 * 1000;

db.collectionGroup("notifications").onSnapshot(
  (snapshot) => {
    snapshot.docChanges().forEach(async (change) => {
      if (change.type !== "added") return;

      const { title, body, createdAt, emailed } = change.doc.data();
      // Skip ones already sent, and old ones so nobody gets flooded
      if (emailed || !createdAt || Date.now() - createdAt.toMillis() > DAY) return;

      const uid = change.doc.ref.parent.parent.id; // users/{uid}/notifications/{id}

      try {
        const { email } = await getAuth().getUser(uid);
        if (!email) return;

        await mailer.sendMail({
          from: `"Project Architects" <${process.env.EMAIL_USER}>`,
          to: email,
          subject: title,
          text: body,
        });
        await change.doc.ref.update({ emailed: true, emailedAt: FieldValue.serverTimestamp() });
      } catch (err) {
        console.error("Email failed:", err.message);
      }
    });
  },
  (err) => console.error("Notification listener stopped:", err.message)
);
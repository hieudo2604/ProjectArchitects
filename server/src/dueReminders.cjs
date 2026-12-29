// Load after emailNotifications.cjs, which initializes Firebase Admin
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const db = getFirestore();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

async function checkDueProjects() {
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD
  const projects = await db.collection("projects").get();

  for (const project of projects.docs) {
    const { name, endDate, memberIds = [] } = project.data();
    if (!endDate) continue;

    const days = Math.round((Date.parse(endDate) - Date.parse(today)) / DAY);
    if (days < 0 || days > 7) continue;

    for (const uid of memberIds) {
      const userRef = db.doc(`users/${uid}`);
      const notifRef = userRef.collection("notifications").doc(`due_${project.id}_${today}`);

      try {
        await db.runTransaction(async (tx) => {
          const user = await tx.get(userRef);
          // Once a day per member per project, even if they deleted it
          if (user.data()?.dueReminders?.[project.id] === today) return;

          tx.set(userRef, { dueReminders: { [project.id]: today } }, { merge: true });
          tx.set(notifRef, {
            title: "Project Due Soon",
            body: `${name} is due in the next 7 days (${endDate}).`,
            read: false,
            createdAt: FieldValue.serverTimestamp(),
          });
        });
      } catch (err) {
        console.error(`Reminder failed for ${uid}:`, err.message);
      }
    }
  }
}

const run = () => checkDueProjects().catch((err) => console.error("Due check failed:", err.message));

run();
setInterval(run, HOUR);
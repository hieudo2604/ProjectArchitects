import { useEffect } from "react";
import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import { db } from "../../config/firebase";

const DAY = 24 * 60 * 60 * 1000;

// endDate is a "YYYY-MM-DD" string
function daysUntil(endDate) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${endDate}T00:00:00`) - today) / DAY);
}

export function useDueSoonNotifications(user) {
  useEffect(() => {
    if (!user) return;

    let projects = [];

    const remind = async ({ id, name, endDate }) => {
      const today = new Date().toLocaleDateString("en-CA");
      const userRef = doc(db, "users", user.uid);
      const notifRef = doc(db, "users", user.uid, "notifications", `due_${id}_${today}`);

      try {
        await runTransaction(db, async (tx) => {
          const userSnap = await tx.get(userRef);
          // Already reminded today, even if the notification was deleted
          if (userSnap.data()?.dueReminders?.[id] === today) return;

          tx.set(userRef, { dueReminders: { [id]: today } }, { merge: true });
          tx.set(notifRef, {
            title: "Project Due Soon",
            body: `${name} is due soon ${endDate}.`,
            read: false,
            createdAt: serverTimestamp(),
          });
        });
      } catch (err) {
        console.error("Failed to create due-date notification:", err);
      }
    };

    const check = () => {
      projects.forEach((project) => {
        if (!project.endDate) return;
        const days = daysUntil(project.endDate);
        if (days >= 0 && days <= 7) remind(project);
      });
    };

    const q = query(collection(db, "projects"), where("memberIds", "array-contains", user.uid));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      projects = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      check();
    });

    // Catches the date change if the app stays open overnight
    const timer = setInterval(check, 60 * 60 * 1000);

    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [user]);
}
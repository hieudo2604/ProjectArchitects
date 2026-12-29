import { useEffect } from "react";
import { arrayUnion, collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../config/firebase";

export function useAcceptInvites(user) {
  useEffect(() => {
    if (!user?.email || !user.emailVerified) return;
    const q = query(collection(db, "invites"), where("email", "==", user.email.toLowerCase()));

    return onSnapshot(q, (snapshot) => {
      snapshot.docs.forEach(async (invite) => {
        try {
          await updateDoc(doc(db, "projects", invite.data().projectId), { memberIds: arrayUnion(user.uid) });
          await deleteDoc(invite.ref);
        } catch (err) {
          console.error("Could not accept invite:", err);
        }
      });
    },
    (err) => console.error("Invites listener:", err.code)
  );
  }, [user]);
}
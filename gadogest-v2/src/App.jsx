import { useState, useEffect } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "./firebase.js";
import Login from "./Login.jsx";
import Dashboard from "./Dashboard.jsx";
import { Beef } from "lucide-react";

export default function App() {
  const [user, setUser]       = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fireUser) => {
      if (fireUser) {
        const perfil = await getDoc(doc(db, "gadogest", "usuarios_" + fireUser.uid));
        setUser({
          uid:   fireUser.uid,
          email: fireUser.email,
          nome:  perfil.exists() ? perfil.data().nome : fireUser.displayName || fireUser.email.split("@")[0],
          role:  perfil.exists() ? perfil.data().role : "membro",
        });
      } else {
        setUser(null);
      }
      setChecking(false);
    });
    return unsub;
  }, []);

  const handleLogout = () => signOut(auth);

  if (checking) return (
    <div style={{ minHeight:"100vh", background:"#1a3a1a", display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"Georgia,serif" }}>
      <div style={{ textAlign:"center", color:"#8bc34a" }}>
        <Beef size={44} style={{ marginBottom:12 }}/>
        <div style={{ fontSize:15, color:"#a5c87a" }}>Verificando acesso...</div>
      </div>
    </div>
  );

  if (!user) return <Login onLogin={setUser}/>;

  return <Dashboard user={user} onLogout={handleLogout}/>;
}
import { useState } from "react";
import { auth, db } from "./firebase.js";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { doc, setDoc, getDoc, collection, getDocs } from "firebase/firestore";
import { Beef, Eye, EyeOff, LogIn, UserPlus, AlertTriangle } from "lucide-react";

const G = "#2d5a1b", G2 = "#1a3a1a", CREAM = "#f7f3eb";

export default function Login({ onLogin }) {
  const [mode, setMode]       = useState("login"); // "login" | "register"
  const [name, setName]       = useState("");
  const [email, setEmail]     = useState("");
  const [pass, setPass]       = useState("");
  const [showPw, setShowPw]   = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  const errMsg = (code) => ({
    "auth/user-not-found":         "E-mail não encontrado.",
    "auth/wrong-password":         "Senha incorreta.",
    "auth/invalid-email":          "E-mail inválido.",
    "auth/email-already-in-use":   "Este e-mail já está cadastrado.",
    "auth/weak-password":          "Senha muito fraca (mínimo 6 caracteres).",
    "auth/too-many-requests":      "Muitas tentativas. Aguarde alguns minutos.",
    "auth/invalid-credential":     "E-mail ou senha incorretos.",
    "auth/operation-not-allowed":  "Login por e-mail/senha não está ativado no Firebase. Vá em Authentication → Método de login → E-mail/senha e ative.",
    "auth/network-request-failed": "Sem conexão com a internet. Verifique sua rede.",
    "auth/configuration-not-found":"Configuração do Firebase incorreta. Verifique as variáveis de ambiente.",
    "auth/internal-error":         "Erro interno do Firebase. Verifique se o Authentication está ativado.",
  }[code] || ("Erro (" + (code||"desconhecido") + "). Verifique se o Authentication (E-mail/senha) está ativado no Firebase."));

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      const perfil = await getDoc(doc(db, "gadogest", "usuarios_" + cred.user.uid));
      onLogin({ uid: cred.user.uid, email: cred.user.email, nome: perfil.exists() ? perfil.data().nome : cred.user.displayName || email.split("@")[0], role: perfil.exists() ? perfil.data().role : "membro" });
    } catch (err) { console.error('Login error:', err.code, err.message); setError(errMsg(err.code)); }
    setLoading(false);
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setError("Informe seu nome."); return; }
    setError(""); setLoading(true);
    try {
      // Check if this is the first user (gets admin role)
      // Cria o usuário PRIMEIRO para ter autenticação antes de ler o Firestore
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      // Agora autenticado, verifica se é o primeiro usuário
      let isFirst = false;
      try {
        const usersSnap = await getDocs(collection(db, "gadogest_usuarios"));
        isFirst = usersSnap.empty;
      } catch(e) {
        // Se não conseguir ler (regras), verifica pelo próprio doc
        isFirst = false;
      }
      await updateProfile(cred.user, { displayName: name });
      const role = isFirst ? "admin" : "membro";
      const perfil = { nome: name, email, role, criadoEm: new Date().toISOString() };
      await setDoc(doc(db, "gadogest", "usuarios_" + cred.user.uid), perfil);
      // Also track in users list
      await setDoc(doc(db, "gadogest_usuarios", cred.user.uid), perfil);
      onLogin({ uid: cred.user.uid, email, nome: name, role });
    } catch (err) { console.error('Register error:', err.code, err.message); setError(errMsg(err.code)); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#1a3a1a 0%,#2d5a1b 40%,#3d7a25 70%,#1a3a1a 100%)", display:"flex", alignItems:"center", justifyContent:"center", padding:16, fontFamily:"Georgia,serif" }}>
      {/* Background pattern */}
      <div style={{ position:"fixed", inset:0, opacity:.06, backgroundImage:"url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%23fff' fill-rule='evenodd'%3E%3Ccircle cx='30' cy='30' r='4'/%3E%3C/g%3E%3C/svg%3E\")", backgroundSize:"30px 30px", pointerEvents:"none" }}/>

      <div style={{ background:"#fff", borderRadius:16, padding:"36px 32px", width:"100%", maxWidth:420, boxShadow:"0 24px 64px rgba(0,0,0,.35)", position:"relative" }}>
        {/* Logo */}
        <div style={{ textAlign:"center", marginBottom:28 }}>
          <div style={{ display:"inline-flex", alignItems:"center", justifyContent:"center", background:G2, borderRadius:16, width:64, height:64, marginBottom:12 }}>
            <Beef size={32} color="#8bc34a"/>
          </div>
          <div style={{ fontSize:24, fontWeight:700, color:G2, letterSpacing:.4 }}>🌿 GadoGest</div>
          <div style={{ fontSize:12, color:"#9a8f7a", marginTop:2 }}>Gestão de Gado de Corte</div>
        </div>

        {/* Tab toggle */}
        <div style={{ display:"flex", background:"#f0ece0", borderRadius:8, padding:3, marginBottom:24, gap:3 }}>
          {[["login","Entrar",<LogIn size={13}/>],["register","Criar conta",<UserPlus size={13}/>]].map(([m,lbl,ic])=>(
            <button key={m} onClick={()=>{setMode(m);setError("");}} style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", gap:5, padding:"8px 0", borderRadius:6, border:"none", cursor:"pointer", fontFamily:"Georgia,serif", fontSize:13, fontWeight:m===mode?700:400, background:m===mode?"#fff":"transparent", color:m===mode?G2:"#5a4f38", boxShadow:m===mode?"0 1px 4px rgba(0,0,0,.12)":"none", transition:"all .15s" }}>
              {ic}{lbl}
            </button>
          ))}
        </div>

        <form onSubmit={mode==="login"?handleLogin:handleRegister}>
          {mode==="register" && (
            <div style={{ marginBottom:14 }}>
              <label style={{ fontSize:12, fontWeight:600, color:"#5a4f38", display:"block", marginBottom:4 }}>Seu nome</label>
              <input style={{ width:"100%", padding:"10px 12px", borderRadius:8, border:"1.5px solid #d9ceb8", fontFamily:"Georgia,serif", fontSize:14, background:"#faf9f5", boxSizing:"border-box", outline:"none" }} placeholder="Ex: João Silva" value={name} onChange={e=>setName(e.target.value)} autoFocus/>
            </div>
          )}

          <div style={{ marginBottom:14 }}>
            <label style={{ fontSize:12, fontWeight:600, color:"#5a4f38", display:"block", marginBottom:4 }}>E-mail</label>
            <input type="email" style={{ width:"100%", padding:"10px 12px", borderRadius:8, border:"1.5px solid #d9ceb8", fontFamily:"Georgia,serif", fontSize:14, background:"#faf9f5", boxSizing:"border-box", outline:"none" }} placeholder="seu@email.com" value={email} onChange={e=>setEmail(e.target.value)} autoFocus={mode==="login"}/>
          </div>

          <div style={{ marginBottom:20 }}>
            <label style={{ fontSize:12, fontWeight:600, color:"#5a4f38", display:"block", marginBottom:4 }}>Senha</label>
            <div style={{ position:"relative" }}>
              <input type={showPw?"text":"password"} style={{ width:"100%", padding:"10px 40px 10px 12px", borderRadius:8, border:"1.5px solid #d9ceb8", fontFamily:"Georgia,serif", fontSize:14, background:"#faf9f5", boxSizing:"border-box", outline:"none" }} placeholder={mode==="register"?"Mínimo 6 caracteres":"••••••••"} value={pass} onChange={e=>setPass(e.target.value)}/>
              <button type="button" onClick={()=>setShowPw(!showPw)} style={{ position:"absolute", right:10, top:"50%", transform:"translateY(-50%)", background:"none", border:"none", cursor:"pointer", color:"#9a8f7a", display:"flex", alignItems:"center" }}>
                {showPw?<EyeOff size={15}/>:<Eye size={15}/>}
              </button>
            </div>
          </div>

          {error && (
            <div style={{ background:"#fee2e2", border:"1px solid #fca5a5", borderRadius:8, padding:"10px 12px", marginBottom:16, display:"flex", alignItems:"center", gap:8, fontSize:13, color:"#991b1b" }}>
              <AlertTriangle size={14}/>{error}
            </div>
          )}

          <button type="submit" disabled={loading} style={{ width:"100%", padding:"12px 0", borderRadius:8, border:"none", cursor:loading?"not-allowed":"pointer", fontFamily:"Georgia,serif", fontSize:15, fontWeight:700, background:loading?"#9ca3af":G, color:"#fff", display:"flex", alignItems:"center", justifyContent:"center", gap:8, transition:"background .15s" }}>
            {loading ? "Aguarde..." : mode==="login" ? <><LogIn size={16}/> Entrar</> : <><UserPlus size={16}/> Criar conta</>}
          </button>
        </form>

        <div style={{ textAlign:"center", marginTop:20, fontSize:12, color:"#9a8f7a" }}>
          {mode==="login" ? <>Novo aqui? <button onClick={()=>{setMode("register");setError("");}} style={{ background:"none", border:"none", color:G, fontWeight:700, cursor:"pointer", fontFamily:"Georgia,serif", fontSize:12 }}>Criar conta</button></> : <>Já tem conta? <button onClick={()=>{setMode("login");setError("");}} style={{ background:"none", border:"none", color:G, fontWeight:700, cursor:"pointer", fontFamily:"Georgia,serif", fontSize:12 }}>Entrar</button></>}
        </div>

        {mode==="register" && (
          <div style={{ marginTop:16, background:"#f0fdf4", border:"1px solid #86efac", borderRadius:8, padding:"10px 12px", fontSize:11, color:"#166534" }}>
            💡 O <strong>primeiro cadastro</strong> recebe acesso de <strong>Administrador</strong> e pode gerenciar os outros usuários da família.
          </div>
        )}
      </div>
    </div>
  );
}
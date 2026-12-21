import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { AppShellRouter } from '../src/App';
import type { AppRole, AuthClient } from '../src/auth/types';
import type { WorkspaceClient } from '../src/features/workspaces/workspace-client';
import '../src/styles/globals.css';
const params=new URLSearchParams(location.search);const role=(params.get('role')??'staff') as AppRole;
const sid=crypto.randomUUID();let signedIn=false;
async function api(path:string,args?:unknown){const res=await fetch(`/__qa-api/${path}`,{method:args?'POST':'GET',headers:{'content-type':'application/json','x-qa-session':sid},body:args?JSON.stringify(args):undefined});if(!res.ok)throw new Error('Synthetic service denied');return res.json();}
const auth:AuthClient={
 getSession:async()=>signedIn?{userId:role}:null,
 onAuthStateChange(cb){const timer=setInterval(()=>{if(signedIn)void api('active').then(v=>{if(!v.active){signedIn=false;cb('SIGNED_OUT',null);}else cb('USER_UPDATED',{userId:role});});},1000);return()=>clearInterval(timer);},
 signInWithPassword:async()=>{signedIn=true;await api('register',{role});return {userId:role,error:null};},
 signOut:async()=>{signedIn=false;},
 loadProfile:async()=>({id:role,role,branchId:'11111111-1111-1111-1111-111111111111',fullName:'Tài khoản kiểm thử',isActive:true,permissionTemplate:params.get('position')??'standard'}),
 getMfaState:async()=>({currentLevel:'aal2',verifiedTotpFactorId:'synthetic-factor'}),
 enrollTotp:async()=>({factorId:'test',qrCode:'',secret:''}),verifyTotp:async()=>({error:null}),updatePassword:async()=>({error:null}),recordDeniedAccess:async(path)=>{await api('denied',{role,path});},
};
const client:WorkspaceClient={load:async(module,branchId,offset)=>api(`workspace/${module}`,{role,branchId,offset}),sessions:async()=>api('sessions'),action:async(name,args)=>{await api('action',{name,args});}};
createRoot(document.getElementById('root')!).render(<MemoryRouter initialEntries={[params.get('path')??'/login']}><AppShellRouter appEnv="development" authClient={auth} workspaceClient={client} /></MemoryRouter>);

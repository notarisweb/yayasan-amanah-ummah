import {betterAuth} from 'better-auth';
import {Pool} from '@neondatabase/serverless';
export function makeAuth(databaseURL:string,secret:string,baseURL:string){
 const pool=new Pool({connectionString:databaseURL,max:2});
 const auth=betterAuth({database:pool,secret,baseURL,basePath:'/api/auth',emailAndPassword:{enabled:true,disableSignUp:true,minPasswordLength:12},rateLimit:{enabled:true,storage:'database',window:60,max:10},session:{expiresIn:60*60*24,updateAge:60*60*4},trustedOrigins:[baseURL],advanced:{useSecureCookies:baseURL.startsWith('https://')}});
 return {auth,pool};
}

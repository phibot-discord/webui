import { THEME_COOKIE, THEME_KEY } from "./config";

export const THEME_SCRIPT = `(function(){try{var v;try{v=localStorage.getItem("${THEME_KEY}")}catch(e){}if(v!=="light"&&v!=="dark"){var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)/);v=m&&m[1]}if(!v)return;var r=document.documentElement;r.setAttribute("data-theme",v);r.style.colorScheme=v}catch(e){}})()`;

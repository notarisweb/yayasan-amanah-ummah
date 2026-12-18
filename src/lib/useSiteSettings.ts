import {useEffect,useState} from 'react';
import {defaultSettings,readSettings,type SiteSettings} from './settings';
let pending:Promise<SiteSettings>|null=null;
function load(){if(!pending)pending=fetch('/api/public/settings').then(r=>{if(!r.ok)throw Error('settings');return r.json()}).then(d=>readSettings(d.settings)).catch(()=>defaultSettings);return pending;}
export function useSiteSettings(){const [settings,setSettings]=useState(defaultSettings);useEffect(()=>{let active=true;load().then(s=>{if(active)setSettings(s)});return()=>{active=false}},[]);return settings}

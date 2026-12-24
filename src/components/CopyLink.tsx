'use client';
import { useState } from 'react';
export function CopyLink({link}:{link:string}){const [copied,setCopied]=useState(false);return <div className="link-field"><input readOnly value={link} aria-label="Enlace para compartir"/><button className="btn btn-outline" onClick={async()=>{await navigator.clipboard.writeText(link);setCopied(true)}}>{copied?'Copiado ✓':'Copiar'}</button></div>}

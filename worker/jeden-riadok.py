# Zmensi worker.js na jeden riadok do Cloudflare editora: python worker/jeden-riadok.py <vystup>
# Vypise dlzku a odtlacok kodu bez medzier, tym sa da porovnat s nasadenou verziou.
import re,sys,hashlib
s=open('worker/worker.js',encoding='utf-8').read()
s='\n'.join(l for l in s.split('\n') if not re.match(r'\s*//',l))
T=re.compile(r"'(?:\\.|[^'\\\n])*'|\s+|[\w$]+|.",re.S)
out=[];i=0
while i<len(s):
    if s[i]=='/' and (''.join(out).rstrip()[-1:] in '(,=:&|!?{;[' ):
        m=re.compile(r"/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\[])+/[a-z]*").match(s,i)
    else: m=T.match(s,i)
    out.append(' ' if m[0].isspace() else m[0]);i=m.end()
r=[]
for j,t in enumerate(out):
    if t==' ':
        if not r or j+1==len(out): continue
        a,b=r[-1][-1],out[j+1][0]
        w=lambda c:c.isalnum() or c in '_$'
        if not((w(a) and w(b)) or (a==b and a in '+-')): continue
    r.append(t)
o=''.join(r);assert o.isascii() and '\n' not in o
n=lambda x:re.sub(r'\s+','',x);assert n(o)==n(s)
open(sys.argv[1],'w',newline='').write(o);print(len(o),hashlib.sha256(n(o).encode()).hexdigest()[:24])

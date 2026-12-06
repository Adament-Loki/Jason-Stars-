# Maps each scale42 item to the classic Stars! part whose icon it reinterprets (names only; no Stars! art is stored here).
import json,glob,os
ART=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(ART)
tiles=set(json.load(open(os.path.join(ART,'stars-reference-ids.json'))))
ALIAS={'snooper-320x':'snooper-320-x','snooper-400x':'snooper-400-x','snooper-500x':'snooper-500-x','snooper-620x':'snooper-620-x',
 'stargate-any-300':'stargateany-300','stargate-any-800':'stargateany-800','stargate-any-any':'stargateany-any'}
ANALOG={'adamantine-plate':'neutronium','dark-matter-lattice':'valanium','symbiotic-armor':'organic-armor',
 'nova-cutter':'heavy-blaster','quasar-lance':'mega-disruptor','void-lance':'anti-matter-pulverizer',
 'plague-bomb':'retro-bomb','void-bomb':'peerless-bomb','aegis-bastion':'gorilla-delagator','apex-suite':'battle-nexus',
 'battle-screen':'bear-neutrino-barrier','command-nexus':'battle-nexus','longshot-array':'peerless-scanner','phantom-suite':'ultra-stealth-cloak',
 'phase-veil':'complete-phase-shield','scout-suite':'rhino-scanner','stealth-screen':'shadow-shield','battle-oracle':'battle-super-computer',
 'quantum-jammer-70':'jammer-50','resonance-capacitor':'flux-capacitor','void-cloak':'ultra-stealth-cloak','zero-point-generator':'anti-matter-generator',
 'cinder-drive':'quick-jump-5','gravimetric-vector-drive':'overthruster','ion-vector-drive':'maneuvering-jet','pathfinder-drive':'long-hump-6',
 'phase-drive':'interspace-10','plasma-vector-drive':'maneuvering-jet','rift-drive':'trans-star-10','starlance-drive':'trans-galactic-drive',
 'vector-thruster':'maneuvering-jet','void-scoop':'galaxy-scoop','regenerative-pod':'multi-function-pod','slipstream-thruster':'overthruster',
 'titan-cargo-pod':'super-cargo-pod','hive-miner':'alien-miner','interdictor-array':'jump-gate','ultra-driver-14':'ultra-driver-13',
 'aegis-dome':'sdi','planetary-lance':'sdi','oracle-eye-1000x':'snooper-620-x','snooper-800x':'snooper-620-x','omniscient-array':'peerless-scanner',
 'oracle-scanner':'eagle-eye-scanner','aegis-lattice':'langston-shell','singularity-shield':'complete-phase-shield','total-terraform-40':'total-terraform-30',
 'singularity-torpedo':'anti-matter-torpedo','citadel-station':'hull-death-star-0','colossus-freighter':'hull-super-freighter-0',
 'leviathan':'hull-nubian-0','warden':'hull-battle-cruiser-0'}
def load():
    out=[]
    for p in sorted(glob.glob(os.path.join(ROOT,'components','*','*.json')))+sorted(glob.glob(os.path.join(ROOT,'hulls','*.json'))):
        d=json.load(open(p)); i=d['id']
        if i in tiles: ref,kind=i,'direct'
        elif 'hull-'+i+'-0' in tiles: ref,kind='hull-'+i+'-0','direct'
        elif i in ALIAS: ref,kind=ALIAS[i],'direct (name alias)'
        elif i in ANALOG: ref,kind=ANALOG[i],'analogue (no Stars! original)'
        else: ref,kind=None,'unmapped'
        assert ref is None or ref in tiles, (i,ref)
        d['_ref']=ref; d['_refkind']=kind; d['_path']=p; out.append(d)
    return out
if __name__=='__main__':
    it=load(); print(len(it), sum(1 for d in it if d['_ref'] is None))
    print(sum(1 for d in it if d['_refkind'].startswith('analogue')))

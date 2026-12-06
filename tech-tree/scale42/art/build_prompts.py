"""Build art/prompts.json: one image prompt per scale42 component and hull.

Run from anywhere: python3 tech-tree/scale42/art/build_prompts.py
"""
import json,sys,re,os
ART=os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0,ART)
from mapping import load
D={}
for n in range(1,5):
    ns={}; exec(open(os.path.join(ART,f'icon_desc_{n}.py')).read(),ns); D.update(ns['D'])
def idesc(ref): return D.get(ref) or D.get(re.sub(r'-0$','',ref))

STYLE=("STYLE (shared across the whole set): modern, high-detail, game-ready sci-fi tech icon in the spirit of a premium 4X strategy game; "
"one single isolated object, centred, filling about 80% of a square 1:1 canvas with clean margins; "
"camera: three-quarter perspective for components and equipment, straight top-down plan view for ship and starbase hulls; "
"smooth dark navy-to-black radial gradient background with no stars, no scenery and no environment; "
"physically based materials (brushed metal, ceramic plating, glass, emissive energy), soft key light from upper left plus a crisp cool-cyan rim light on the right edge, subtle ambient occlusion; "
"bold readable silhouette and strong value contrast so the shape still reads at 64x64 pixels; limited palette built around the category accent colour given below; "
"no text, no numbers, no letters, no logos, no UI frame, no border, no drop-shadow box, no watermark.")

PAL={'Engine':'warm amber-gold housings with glowing orange/plasma-blue exhaust accents',
'BeamWeapon':'brushed brass and gunmetal with hot red-orange emitter glow and electric-blue focusing coils; always a ship-mounted weapon module, never a handheld gun (no grip, stock or trigger)',
'Torpedo':'white ceramic and steel casing with crimson warhead and red markings',
'Bomb':'dull brass and olive-steel ordnance with crimson or toxic accents; ship-carried ordnance, not a handheld object',
'Armor':'heavy plate materials (steel, alloy, crystal) with restrained cool-grey highlights; the material colour itself is the accent',
'Shield':'translucent glowing force-field bubbles in blue-violet or rose, around a metallic emitter core',
'Scanner':'emerald-green sensor dishes on white-ceramic and chrome bodies with blue sensor tips',
'PlanetaryScanner':'emerald-green ground-based sensor arrays on a dark rust-brown armoured base plate',
'PlanetaryDefense':'military grey and gunmetal ground installations on a dark rust-brown armoured base plate with defensive energy glow',
'Electrical':'white ceramic and chrome electronics with magenta, cyan and violet energy cores',
'Mechanical':'clean white and pale-grey industrial modules with red or blue utility accents',
'MineLayer':'brass and gold naval-mine hardware with red trigger tips, or violet lattice for speed traps',
'MineRobot':'cream ceramic domes on rust-orange robotic claw legs',
'Orbital':'large orbital machinery in white and steel with blue-violet energy and red beacon lights',
'Terraforming':'a small stylised living planet held in a mechanical ring-gauge, with blue (gravity), green (radiation) and red (temperature) energy arcs',
'Planetary':'a small stylised planet being reshaped by a radiant golden-white creation field',
'ShipHull':'pale grey and white hull plating with blue-cyan engine glow and small running lights',
'StarbaseHull':'massive steel-grey orbital structures with cyan window lights and red beacons'}

def tier(d):
    mx=max(d['techLevel'].values())
    if mx<=8: return 'early-game (tier 1 of 4): simple, rugged, slightly utilitarian construction with few parts'
    if mx<=20: return 'mid-game (tier 2 of 4): refined engineering, more paneling and machined detail, modest energy glow'
    if mx<=32: return 'advanced (tier 3 of 4): sleek, dense high-tech detailing, stronger emissive energy effects'
    return 'apex late-game (tier 4 of 4): exotic, near-magical technology, intricate filigree, intense controlled energy'

def stats_txt(d):
    s=d.get('stats',{}); out=[]
    for k,v in s.items():
        if k=='fuelUsage' or isinstance(v,(list,dict)): continue
        if v in (False,None,0): continue
        out.append(f'{k}={v}')
    return ', '.join(out[:10])

# per-item visual direction for parts with no Stars! original (and combined parts)
NOTE={
'adamantine-plate':'a thick dense slab of dark gunmetal plate with deep machined grooves, heavier and blockier than Neutronium',
'dark-matter-lattice':'a light open lattice of black-violet struts with faint purple glow in the nodes, clearly lighter than solid plate',
'symbiotic-armor':'living plate: chitin-like overlapping scales in green-violet with glowing veins showing self-repair',
'nova-cutter':'a short compact plasma cutter barrel with a white-hot plasma nozzle and cooling fins, aggressive and quick-looking',
'quasar-lance':'a long slender lance barrel with a swirling blue-white accretion-disc core at the breech',
'void-lance':'the ultimate beam: a long black-and-gold lance with a contained void sphere at the breech and violet-white beam crackling at the tip',
'plague-bomb':'a sealed biohazard canister bomb with green glowing vials visible through windows, brass fins',
'void-bomb':'a sleek smart bomb with a black vacuum-sphere warhead distorting light around it',
'aegis-bastion':'a gorilla-style ribbed shield emitter sphere encased in heavy neutronium armour plates, inside a blue-violet bubble',
'apex-suite':'a compact ultimate electronics core: targeting ring gantry, fiery cloak orb, antenna crown and capacitor sphere fused into one elegant module',
'battle-screen':'a combined module: ribbed shield sphere in a blue bubble with a capacitor sphere and small jammer antennae',
'command-nexus':'a white command console with a ring gantry holding a glowing orb, capacitor sphere and dense antenna crown fused together',
'longshot-array':'a large green sensor dish with a wire-cage core, fused with a red fuel cell and a cloak orb',
'phantom-suite':'a fiery cloak orb with angled exhausts, small antenna spokes and a tachyon drum fused into one module',
'phase-veil':'a rose phase-shield bubble around a saucer emitter, with a fiery cloak orb fused at its side',
'scout-suite':'a compact green scanner dish with a small fuel capsule and a cloak orb fused together',
'stealth-screen':'a flat blue shield field around a mottled cloak orb with small jammer antennae',
'battle-oracle':'a white targeting console with a multi-ring reticle and a glowing blue predictive-AI crystal',
'quantum-jammer-70':'a crown of many spoke antennae around a pulsing quantum crystal, more advanced than Jammer 50',
'resonance-capacitor':'an opened chrome sphere revealing a vibrating cyan-violet tuning-fork resonance core',
'void-cloak':'a black sphere that seems to swallow light, with white caps and a faint violet event-horizon halo',
'zero-point-generator':'a compact reactor sphere with a glowing white zero-point core inside a cage of coils, small fuel tank attached',
'cinder-drive':'a crude, soot-stained starter thruster: a single sphere and stubby nozzle with smoky orange glow',
'gravimetric-vector-drive':'a capital-ship maneuvering module: a gold hemisphere bristling with gimballed nozzles and a violet gravity-lens ring',
'ion-vector-drive':'a capital-ship maneuvering module: a gold dome with four blue ion nozzles',
'pathfinder-drive':'a lean long-range drive with a single torus ring and an efficient narrow nozzle',
'phase-drive':'a travel drive of clustered spheres shimmering half out of phase with a teal glow',
'plasma-vector-drive':'a capital-ship maneuvering module: a gold dome with six orange plasma nozzles',
'rift-drive':'the best travel engine: chrome sphere cluster with a space-folding violet rift distortion ahead of the nozzle',
'starlance-drive':'a streamlined lance-shaped travel drive with yellow spheres and a long bright spike nozzle',
'vector-thruster':'a basic capital-ship maneuvering module: a small gold dome with a few vectored nozzles',
'void-scoop':'a huge dark mesh ram-scoop funnel glowing violet as it drinks fuel from the void',
'regenerative-pod':'a white module with a glowing green repair cradle and small robotic arms',
'slipstream-thruster':'a gold hemisphere pod with ringed nozzles and a blue slipstream wake',
'titan-cargo-pod':'a huge armoured white cargo container with reinforced ribs and hatches',
'hive-miner':'a swarm-hive dome of hexagonal cells on rust claw legs, tiny drones around it',
'interdictor-array':'a circular orbital ring array with jamming spikes and a dark disrupted iris',
'ultra-driver-14':'the top mass driver: a long launch-rail ring arcing around a small planet with a glowing packet',
'aegis-dome':'a hexagonal energy dome over a ground fortification on a rust-brown base plate',
'planetary-lance':'a tall ground-based beam lance tower on a rust-brown base plate',
'oracle-eye-1000x':'the ultimate planetary scanner: a huge multi-dish green array with a glowing eye-like core on a rust-brown base plate',
'snooper-800x':'a large green radar horn with a white wire-cage drum and extra sensor fins on a rust-brown base plate',
'omniscient-array':'the best ship scanner: a large green dish with a glowing all-seeing lens core and wire cage',
'oracle-scanner':'a deep-space green dish with stacked white cylinders and a piercing blue lens',
'aegis-lattice':'a woven hexagonal energy lattice bubble around a compact emitter',
'singularity-shield':'a tiny black singularity at the centre with light visibly bending around it inside a rose-violet bubble',
'total-terraform-40':'the ultimate terraformer: the ring gauge fully lit in all three colours with energy arcs reaching the planet',
'singularity-torpedo':'a long torpedo with a contained micro-singularity warhead warping light at the nose',
'citadel-station':'a massive fortress starbase: armoured citadel with layered battlements, turret rings and a glowing core, larger than a Death Star',
'colossus-freighter':'the largest freighter: an enormous long chain of white cargo modules with a command section and a red hatch ring',
'leviathan':'a colossal capital warship: long armoured spine, four travel engines and a maneuvering ring, rows of turrets',
'warden':'a heavy cruiser: thicker and more armoured than a cruiser, with a broad prow and side sponsons',
}

def view(d): return 'top-down plan view' if d['category'] in ('ShipHull','StarbaseHull') else 'three-quarter perspective view'

def series(items):
    from collections import defaultdict
    g=defaultdict(list)
    for d in items:
        if not d['_refkind'].startswith('analogue'): g[idesc(d['_ref'])].append(d)
    S={}
    for k,v in g.items():
        if len(v)<2: continue
        v.sort(key=lambda d:(sum(d['techLevel'].values()),d.get('mass',0)))
        for i,d in enumerate(v):
            S[d['id']]=f"Series: this is variant {i+1} of {len(v)} in a family that shared one classic icon ({', '.join(x['name'] for x in v)}); make it visibly distinct from its siblings, scaling size, complexity and glow with its rank. "
    return S
def build():
    global SERIES
    SERIES=series(load())
    out=[]
    for d in load():
        ref=d['_ref']; analog=d['_refkind'].startswith('analogue')
        icon=idesc(ref); picon=icon.replace(', on starfield','')
        icon_description=('No Stars! original; nearest analogue is "%s": %s'%(ref.replace('hull-','').replace('-0',''),icon)) if analog else icon
        comp=f"{d['name']}: {d['description']} Category {d['category']}"
        st=stats_txt(d)
        if st: comp+=f"; key stats: {st}"
        if d.get('mass'): comp+=f"; mass {d['mass']} kT"
        if d.get('slots'): comp+='; slots: '+', '.join(f"{x['count']}x {x['type']}" for x in d['slots'])
        comp+=f". Tech tier: {tier(d).split(':')[0]}."
        hint = 'Translate any numbers or text painted on the original into purely visual cues (rings, glow intensity, size), never written digits. ' if re.search(r'number|text|\+/-|infinity',icon or '') else ''
        if analog:
            subj=f"Subject: \"{d['name']}\", a new {d["category"]} design with no direct Stars! predecessor. Design it as {NOTE[d['id']]}. Borrow only loose cues from this reference: {picon}. "
        else:
            extra=f" Design direction: {NOTE[d['id']]}." if d['id'] in NOTE else ''
            subj=f"Subject: \"{d['name']}\". Reinterpret (do not copy) the classic icon, which shows {picon}; keep its recognisable silhouette and colour cues but rebuild it as a modern detailed object.{extra} "
        fn=f"Function: {d['description']}"
        ser=SERIES.get(d['id'])
        if st: fn+=f" ({st})"
        prompt=(f"{STYLE}\n\nCATEGORY PALETTE: {PAL[d['category']]}.\nVIEW: {view(d)}.\n"
                f"{subj}{fn}. {hint}{ser or ''}Visual tier: {tier(d)}.")
        out.append({'id':d['id'],'name':d['name'],'category':d['category'],
            'stars_reference_tile':ref,'reference_kind':d['_refkind'],
            'icon_description':icon_description,'component_description':comp,'prompt':prompt})
    return out
if __name__=='__main__':
    o=build(); json.dump({'style_block':STYLE,'category_palettes':PAL,'items':o},open(os.path.join(ART,'prompts.json'),'w'),indent=1)
    print(len(o), len({x['prompt'] for x in o}))

// LeafFree taxonomy: 33 crops, 192 disease/injury classes + 33 healthy classes = 225 classes.
// Every entry is a real, documented condition. `cues` is a short visual description used
// as part of the CLIP prompt text. Keep each cue concrete and visible on the leaf.

export const CROPS = [
  {
    id: 'rice', name: 'Rice', aliases: ['paddy'],
    look: 'long narrow grass like blades with rough parallel veins',
    diseases: [
      ['bacterial_leaf_blight', 'Bacterial leaf blight', 'yellow to white water-soaked streaks along the leaf edges that dry and turn straw coloured'],
      ['brown_spot', 'Brown spot', 'many small oval brown spots with grey centres scattered over the leaf'],
      ['leaf_smut', 'Leaf smut', 'small raised black velvety spots on the leaf surface'],
      ['blast', 'Blast', 'spindle shaped grey lesions with dark brown borders and grey centres'],
      ['tungro', 'Tungro', 'yellow to orange discolouration starting from the leaf tip'],
      ['sheath_blight', 'Sheath blight', 'irregular grey-white lesions with brown margins on the leaf sheath'],
      ['narrow_brown_leaf_spot', 'Narrow brown leaf spot', 'narrow short brown streaks parallel to the leaf veins'],
      ['bacterial_leaf_streak', 'Bacterial leaf streak', 'thin translucent yellowish streaks between the veins'],
      ['false_smut', 'False smut', 'large orange to greenish velvet balls on the panicle and upper leaf'],
    ],
  },
  {
    id: 'common_bean', name: 'Bean', aliases: ['common bean', 'french bean', 'kidney bean'],
    look: 'trifoliate compound leaf with three oval leaflets',
    diseases: [
      ['anthracnose', 'Anthracnose', 'dark sunken lesions with reddish brown borders along the veins'],
      ['angular_leaf_spot', 'Angular leaf spot', 'grey brown angular spots limited by the veins'],
      ['bean_rust', 'Bean rust', 'small reddish brown powdery pustules on the underside of the leaf'],
      ['bacterial_blight', 'Bacterial blight', 'water-soaked brown patches with a yellow halo'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the upper leaf surface'],
      ['mosaic_virus', 'Mosaic virus', 'light and dark green mottled mosaic patterns with puckered leaves'],
      ['web_blight', 'Web blight', 'brown lesions with fine white fungal threads on the leaf'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'concentric dark brown rings forming a target pattern'],
    ],
  },
  {
    id: 'pumpkin', name: 'Pumpkin', aliases: ['pumpkin gourd'],
    look: 'very large broad lobed leaf with a hairy surface and palmate veins',
    diseases: [
      ['powdery_mildew', 'Powdery mildew', 'white powdery spots spreading over the leaf surface'],
      ['downy_mildew', 'Downy mildew', 'yellow angular patches on the upper leaf with grey mould below'],
      ['anthracnose', 'Anthracnose', 'irregular brown lesions with dark margins on the leaf'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'round grey spots with dark brown margins and pale centres'],
      ['mosaic_virus', 'Mosaic virus', 'mottled light and dark green mosaic with distorted growth'],
      ['bacterial_wilt', 'Bacterial wilt', 'sudden wilting and dull green leaves that dry and turn brown'],
    ],
  },
  {
    id: 'okra', name: 'Okra', aliases: ['lady finger', 'bhindi'],
    look: 'palmate lobed leaf with five to seven pointed lobes',
    diseases: [
      ['yellow_vein_mosaic', 'Yellow vein mosaic', 'bright yellow network along the veins with pale green leaf tissue'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery growth on the upper leaf surface'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown concentric spots with a target like pattern'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'small round grey spots with a dark purple border'],
      ['anthracnose', 'Anthracnose', 'brown dying patches along the leaf margins and veins'],
      ['enation_leaf_curl', 'Enation leaf curl', 'upward curling leaves with raised vein swellings on the underside'],
    ],
  },
  {
    id: 'chilli', name: 'Chilli', aliases: ['chili', 'pepper', 'capsicum'],
    look: 'smooth oval pointed leaf with an entire margin',
    diseases: [
      ['anthracnose', 'Anthracnose', 'sunken circular lesions with dark borders and grey centres'],
      ['bacterial_leaf_spot', 'Bacterial leaf spot', 'small water-soaked spots turning brown with yellow halos'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery coating that causes the leaf to curl'],
      ['leaf_curl_virus', 'Leaf curl virus', 'severely curled and puckered leaves with stunted growth'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with light green patches'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'round brown spots with pale grey centres'],
      ['phytophthora_blight', 'Phytophthora blight', 'large dark water-soaked patches that spread quickly'],
    ],
  },
  {
    id: 'papaya', name: 'Papaya', aliases: [],
    look: 'large deeply lobed palmate leaf on a long stalk',
    diseases: [
      ['ringspot_virus', 'Ringspot virus', 'yellow rings and mosaic mottling with distorted narrow leaves'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the leaf surface'],
      ['anthracnose', 'Anthracnose', 'brown spots with dark margins on the leaf'],
      ['bacterial_spot', 'Bacterial spot', 'small dark water-soaked spots with yellow halos'],
      ['mosaic_virus', 'Mosaic virus', 'light and dark green mosaic patches on the leaf'],
      ['leaf_blight', 'Leaf blight', 'large brown necrotic patches spreading from the leaf tip'],
    ],
  },
  {
    id: 'bottle_gourd', name: 'Bottle gourd', aliases: ['calabash', 'lauki'],
    look: 'large soft hairy lobed leaf with rounded lobes',
    diseases: [
      ['powdery_mildew', 'Powdery mildew', 'white powdery spots covering the leaf'],
      ['downy_mildew', 'Downy mildew', 'yellow angular spots on the upper leaf with grey growth below'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with blistered leaves'],
      ['anthracnose', 'Anthracnose', 'dark brown lesions with a lighter centre'],
      ['leaf_spot', 'Leaf spot', 'small round brown spots scattered on the leaf'],
    ],
  },
  {
    id: 'ridge_gourd', name: 'Ridge gourd', aliases: ['sponge gourd'],
    look: 'rough hairy lobed leaf with toothed edges',
    diseases: [
      ['powdery_mildew', 'Powdery mildew', 'white powdery growth on the leaf surface'],
      ['downy_mildew', 'Downy mildew', 'yellow patches on the upper leaf with grey mould below'],
      ['mosaic_virus', 'Mosaic virus', 'mottled light and dark green mosaic leaves'],
      ['anthracnose', 'Anthracnose', 'brown angular lesions on the leaf'],
      ['leaf_spot', 'Leaf spot', 'small circular brown spots with pale centres'],
    ],
  },
  {
    id: 'snake_gourd', name: 'Snake gourd', aliases: [],
    look: 'broad lobed leaf with pointed tips and a hairy surface',
    diseases: [
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with distorted growth'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery coating on the upper leaf'],
      ['downy_mildew', 'Downy mildew', 'yellow angular patches with greyish underside'],
      ['leaf_spot', 'Leaf spot', 'round brown spots scattered over the leaf'],
    ],
  },
  {
    id: 'banana', name: 'Banana', aliases: ['plantain'],
    look: 'very large paddle shaped leaf with a thick midrib and parallel veins',
    diseases: [
      ['yellow_sigatoka', 'Yellow sigatoka', 'narrow yellow streaks that become brown spots with grey centres'],
      ['black_sigatoka', 'Black sigatoka', 'black streaks and spots with dark borders on the leaf'],
      ['panama_wilt', 'Panama wilt', 'yellowing of older leaves that collapse and hang down'],
      ['bunchy_top', 'Bunchy top', 'dark green streaks along the veins with bunched narrow leaves'],
      ['banana_streak_virus', 'Banana streak virus', 'yellow to brown streaks parallel to the veins'],
      ['cordana_leaf_spot', 'Cordana leaf spot', 'oval brown spots with a yellow halo and grey centre'],
    ],
  },
  {
    id: 'cucumber', name: 'Cucumber', aliases: [],
    look: 'rough triangular lobed leaf with a hairy surface',
    diseases: [
      ['downy_mildew', 'Downy mildew', 'yellow angular spots limited by veins with greyish mould below'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the leaf'],
      ['angular_leaf_spot', 'Angular leaf spot', 'brown angular water-soaked spots bounded by veins'],
      ['anthracnose', 'Anthracnose', 'round dark brown lesions with lighter centres'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with wrinkled leaves'],
      ['target_leaf_spot', 'Target leaf spot', 'brown spots with concentric rings'],
      ['scab', 'Scab', 'small dark sunken spots with yellow halos'],
    ],
  },
  {
    id: 'yardlong_bean', name: 'Yardlong bean', aliases: ['cowpea', 'bora'],
    look: 'trifoliate compound leaf with three smooth leaflets',
    diseases: [
      ['mosaic_virus', 'Mosaic virus', 'mottled light and dark green mosaic pattern'],
      ['bacterial_blight', 'Bacterial blight', 'water-soaked brown patches with yellow halos'],
      ['anthracnose', 'Anthracnose', 'dark sunken lesions along the veins'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery growth on the leaf surface'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'round grey spots with brown margins'],
      ['rust', 'Rust', 'reddish brown powdery pustules on the leaf'],
    ],
  },
  {
    id: 'eggplant', name: 'Eggplant', aliases: ['brinjal', 'aubergine'],
    look: 'large oval leaf with a wavy lobed margin and velvety surface',
    diseases: [
      ['bacterial_wilt', 'Bacterial wilt', 'wilting of the whole plant with yellowing and brown dried leaves'],
      ['little_leaf', 'Little leaf', 'very small narrow pale green leaves with short internodes'],
      ['phomopsis_blight', 'Phomopsis blight', 'pale brown spots with concentric rings and grey centres'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'angular grey brown spots with dark margins'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with dark green blisters'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the upper leaf'],
      ['anthracnose', 'Anthracnose', 'sunken dark brown lesions on the leaf and fruit'],
    ],
  },
  {
    id: 'tomato', name: 'Tomato', aliases: [],
    look: 'compound leaf with serrated oval leaflets',
    diseases: [
      ['early_blight', 'Early blight', 'dark brown concentric target spots with a yellow halo'],
      ['late_blight', 'Late blight', 'large water-soaked grey green patches with white mould'],
      ['bacterial_spot', 'Bacterial spot', 'small dark spots with yellow halos on the leaf'],
      ['leaf_mold', 'Leaf mold', 'pale yellow patches on the upper leaf with olive mould below'],
      ['septoria_leaf_spot', 'Septoria leaf spot', 'many small spots with grey centres and dark borders'],
      ['spider_mite_damage', 'Spider mite damage', 'fine yellow speckling with tiny webbing and dry patches'],
      ['target_spot', 'Target spot', 'brown spots with concentric rings and a yellow halo'],
      ['mosaic_virus', 'Mosaic virus', 'mottled light and dark green mosaic with distorted leaves'],
      ['yellow_leaf_curl', 'Yellow leaf curl', 'upward curling yellowish leaves with stunted growth'],
      ['anthracnose', 'Anthracnose', 'sunken circular lesions with dark margins'],
    ],
  },
  {
    id: 'radish', name: 'Radish', aliases: ['daikon', 'mooli'],
    look: 'deeply lobed rough leaf with a large terminal lobe',
    diseases: [
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown spots with concentric rings and yellow halos'],
      ['downy_mildew', 'Downy mildew', 'yellow patches on the upper leaf with white mould below'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery growth on the leaf surface'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with pale green patches'],
    ],
  },
  {
    id: 'turnip', name: 'Turnip', aliases: ['shalgam'],
    look: 'lobed rough green leaf with a large terminal lobe',
    diseases: [
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'dark brown concentric spots with yellow halos'],
      ['downy_mildew', 'Downy mildew', 'yellow angular patches with greyish mould below'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery coating on the leaves'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with distorted leaves'],
    ],
  },
  {
    id: 'cabbage', name: 'Cabbage', aliases: [],
    look: 'thick waxy blue green leaf with a smooth wavy margin',
    diseases: [
      ['black_rot', 'Black rot', 'yellow V shaped patches at the leaf edge with black veins'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown concentric spots with yellow halos'],
      ['downy_mildew', 'Downy mildew', 'yellow patches with white fluffy mould on the underside'],
      ['ring_spot', 'Ring spot', 'pale circular rings and spots on the leaf'],
      ['bacterial_soft_rot', 'Bacterial soft rot', 'water-soaked mushy brown areas on the leaf'],
      ['diamondback_moth_damage', 'Diamondback moth damage', 'small holes and eaten patches with pale green larvae'],
    ],
  },
  {
    id: 'cauliflower', name: 'Cauliflower', aliases: [],
    look: 'long upright blue green leaf with a smooth margin',
    diseases: [
      ['black_rot', 'Black rot', 'yellow V shaped lesions at the leaf margin with black veins'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown target spots with yellow halos'],
      ['downy_mildew', 'Downy mildew', 'yellow patches on the upper leaf with white mould below'],
      ['ring_spot', 'Ring spot', 'pale round rings and spots on the leaf'],
      ['diamondback_moth_damage', 'Diamondback moth damage', 'small holes and chewed patches on the leaf'],
    ],
  },
  {
    id: 'maize', name: 'Maize', aliases: ['corn'],
    look: 'long broad strap like leaf with a wavy margin and parallel veins',
    diseases: [
      ['northern_leaf_blight', 'Northern leaf blight', 'long grey green cigar shaped lesions'],
      ['common_rust', 'Common rust', 'small reddish brown raised pustules on both leaf surfaces'],
      ['gray_leaf_spot', 'Gray leaf spot', 'narrow rectangular grey lesions between the veins'],
      ['southern_leaf_blight', 'Southern leaf blight', 'large tan lesions with brown borders'],
      ['bacterial_leaf_streak', 'Bacterial leaf streak', 'thin translucent streaks along the leaf'],
      ['smut', 'Smut', 'large grey white galls on the leaf and stem'],
      ['fall_armyworm_damage', 'Fall armyworm damage', 'ragged holes and eaten leaf edges with dark frass'],
      ['mosaic', 'Mosaic', 'alternating light and dark green mosaic stripes'],
    ],
  },
  {
    id: 'wheat', name: 'Wheat', aliases: [],
    look: 'long narrow grass blade with parallel veins',
    diseases: [
      ['yellow_rust', 'Yellow rust', 'yellow orange powdery stripes of pustules along the veins'],
      ['brown_rust', 'Brown rust', 'scattered orange brown oval pustules on the leaf'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the leaf surface'],
      ['septoria_leaf_blotch', 'Septoria leaf blotch', 'pale blotches with dark brown pycnidia spots'],
      ['bacterial_leaf_streak', 'Bacterial leaf streak', 'water-soaked streaks that turn translucent'],
      ['loose_smut', 'Loose smut', 'black powdery spore masses replacing the ear'],
      ['leaf_blight', 'Leaf blight', 'irregular brown lesions spreading over the leaf'],
    ],
  },
  {
    id: 'potato', name: 'Potato', aliases: [],
    look: 'compound leaf with oval leaflets and a wrinkled surface',
    diseases: [
      ['early_blight', 'Early blight', 'brown concentric target spots with yellow halos'],
      ['late_blight', 'Late blight', 'large water-soaked dark patches with white mould at the edge'],
      ['bacterial_wilt', 'Bacterial wilt', 'wilting and yellowing of the leaves with a brown stem'],
      ['leaf_roll_virus', 'Leaf roll virus', 'upward rolling of the leaflets with leathery pale leaves'],
      ['mosaic_virus', 'Mosaic virus', 'mottled light and dark green mosaic pattern'],
      ['verticillium_wilt', 'Verticillium wilt', 'yellowing between the veins from the leaf margin inward'],
      ['brown_spot', 'Brown spot', 'small brown spots with a target like pattern'],
    ],
  },
  {
    id: 'groundnut', name: 'Groundnut', aliases: ['peanut'],
    look: 'compound leaf with four oval hairy leaflets',
    diseases: [
      ['early_leaf_spot', 'Early leaf spot', 'dark brown circular spots with yellow halos'],
      ['late_leaf_spot', 'Late leaf spot', 'black brown spots with little yellowing'],
      ['rust', 'Rust', 'orange brown pustules on the underside of the leaf'],
      ['bacterial_wilt', 'Bacterial wilt', 'sudden wilting with yellowing of the leaves'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic pattern with stunted leaves'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown target spots with concentric rings'],
    ],
  },
  {
    id: 'soybean', name: 'Soybean', aliases: ['soya bean'],
    look: 'trifoliate compound leaf with three oval hairy leaflets',
    diseases: [
      ['bacterial_blight', 'Bacterial blight', 'small angular water-soaked spots with yellow halos'],
      ['frogeye_leaf_spot', 'Frogeye leaf spot', 'grey spots with a dark reddish brown border'],
      ['rust', 'Rust', 'small reddish brown powdery pustules on the leaf'],
      ['mosaic_virus', 'Mosaic virus', 'mottled mosaic with puckered dark green leaves'],
      ['target_spot', 'Target spot', 'brown lesions with concentric rings'],
      ['downy_mildew', 'Downy mildew', 'pale yellow patches with grey mould below'],
    ],
  },
  {
    id: 'mango', name: 'Mango', aliases: [],
    look: 'long leathery lance shaped leaf with a prominent midrib',
    diseases: [
      ['anthracnose', 'Anthracnose', 'dark brown spots with a yellow halo and grey centre'],
      ['bacterial_black_spot', 'Bacterial black spot', 'raised black angular spots with yellow halos'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery growth on the young leaves'],
      ['malformation', 'Malformation', 'excessive dark green bunched growth of the new leaves'],
      ['sooty_mould', 'Sooty mould', 'black soot like coating on the upper leaf surface'],
      ['leaf_gall', 'Leaf gall', 'raised brown gall like swellings on the leaf'],
    ],
  },
  {
    id: 'citrus', name: 'Citrus', aliases: ['lemon', 'orange', 'lime', 'mandarin'],
    look: 'glossy oval leaf with a winged stalk and visible oil glands',
    diseases: [
      ['canker', 'Citrus canker', 'raised corky brown lesions with a yellow halo'],
      ['greening', 'Greening (HLB)', 'blotchy yellow mottling with a lopsided distorted leaf'],
      ['black_spot', 'Black spot', 'small black spots with grey centres and yellow halos'],
      ['scab', 'Scab', 'raised warty corky lesions on the leaf'],
      ['melanose', 'Melanose', 'many small dark brown raised dots on the leaf'],
      ['sooty_mould', 'Sooty mould', 'black soot like fungal coating on the leaf'],
      ['tristeza', 'Tristeza', 'pale yellowing of the veins with small leaves'],
    ],
  },
  {
    id: 'grape', name: 'Grape', aliases: [],
    look: 'broad lobed leaf with toothed edges and palmate veins',
    diseases: [
      ['downy_mildew', 'Downy mildew', 'yellow oil spots on the upper leaf with white down below'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery coating on the leaf surface'],
      ['anthracnose', 'Anthracnose', 'sunken dark brown spots with a grey centre'],
      ['leaf_spot', 'Leaf spot', 'dark brown angular spots with a darker border'],
      ['rust', 'Rust', 'orange brown pustules on the underside of the leaf'],
      ['black_rot', 'Black rot', 'circular brown lesions with black dots inside'],
      ['esca', 'Esca', 'yellow and brown tiger stripe bands between the veins'],
    ],
  },
  {
    id: 'apple', name: 'Apple', aliases: [],
    look: 'oval serrated leaf with a soft hairy underside',
    diseases: [
      ['apple_scab', 'Apple scab', 'olive green to black velvety spots on the leaf'],
      ['cedar_apple_rust', 'Cedar apple rust', 'bright yellow orange spots with a red border'],
      ['powdery_mildew', 'Powdery mildew', 'white powdery patches on the leaf and shoot'],
      ['fire_blight', 'Fire blight', 'blackened shoots with a scorched curled leaf'],
      ['black_rot', 'Black rot', 'brown to black spots with concentric rings'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'brown spots with dark concentric rings'],
      ['mosaic', 'Mosaic', 'pale yellow mosaic mottling on the leaf'],
    ],
  },
  {
    id: 'tea', name: 'Tea', aliases: [],
    look: 'small oval serrated leaf with a pointed tip',
    diseases: [
      ['blister_blight', 'Blister blight', 'pale yellow blisters with a white powdery underside'],
      ['grey_blight', 'Grey blight', 'irregular grey brown patches from the leaf tip'],
      ['red_rust', 'Red rust', 'orange to red rust like patches on the leaf'],
      ['brown_blight', 'Brown blight', 'brown patches with a yellow halo on the leaf'],
    ],
  },
  {
    id: 'coffee', name: 'Coffee', aliases: [],
    look: 'glossy oval leaf with wavy margins growing in opposite pairs',
    diseases: [
      ['coffee_leaf_rust', 'Coffee leaf rust', 'orange yellow powdery spots on the underside of the leaf'],
      ['cercospora_leaf_spot', 'Cercospora leaf spot', 'round grey spots with a brown border'],
      ['brown_eye_spot', 'Brown eye spot', 'small brown spots with a grey centre'],
    ],
  },
  {
    id: 'cotton', name: 'Cotton', aliases: [],
    look: 'broad lobed leaf with three to five pointed lobes',
    diseases: [
      ['bacterial_blight', 'Bacterial blight', 'angular water-soaked brown spots with yellow halos'],
      ['leaf_curl_virus', 'Leaf curl virus', 'thickened curled leaves with dark green veins and enations'],
      ['alternaria_leaf_spot', 'Alternaria leaf spot', 'round brown target spots with purple margins'],
      ['grey_mildew', 'Grey mildew', 'pale yellow patches with grey powdery growth below'],
      ['verticillium_wilt', 'Verticillium wilt', 'yellow and brown patches between the veins'],
    ],
  },
  {
    id: 'sugarcane', name: 'Sugarcane', aliases: [],
    look: 'long broad grass blade with a thick white midrib',
    diseases: [
      ['red_rot', 'Red rot', 'red brown discolouration with white patches inside the midrib'],
      ['rust', 'Rust', 'small reddish brown elongated pustules on the leaf'],
      ['yellow_leaf_disease', 'Yellow leaf disease', 'yellowing of the midrib and leaf blade'],
      ['pokkah_boeng', 'Pokkah boeng', 'wrinkled twisted young leaves with red brown streaks'],
    ],
  },
  {
    id: 'onion', name: 'Onion', aliases: [],
    look: 'hollow cylindrical blue green leaf',
    diseases: [
      ['purple_blotch', 'Purple blotch', 'purple brown oval lesions with a pale centre'],
      ['downy_mildew', 'Downy mildew', 'pale yellow patches with grey violet mould'],
      ['stemphylium_blight', 'Stemphylium blight', 'small yellow orange spots that turn brown'],
      ['leaf_blight', 'Leaf blight', 'brown lesions spreading from the leaf tip'],
    ],
  },
  {
    id: 'garlic', name: 'Garlic', aliases: [],
    look: 'narrow flat grass like leaf',
    diseases: [
      ['purple_blotch', 'Purple blotch', 'sunken purple brown lesions on the leaf'],
      ['downy_mildew', 'Downy mildew', 'pale yellow patches with grey violet mould'],
      ['rust', 'Rust', 'orange yellow powdery pustules on the leaf'],
      ['mosaic_virus', 'Mosaic virus', 'yellow mosaic streaks and twisted leaves'],
    ],
  },
];

export const HEALTHY = { id: 'healthy', name: 'Healthy', cues: 'uniform green leaf with no spots, lesions, holes or discolouration' };

// Non-leaf / rejection prompts. The model uses these to refuse a photo that has
// no clear leaf in it, instead of inventing a disease.
export const NEGATIVE_PROMPTS = [
  'a photo of a person',
  'a photo of a hand holding a phone',
  'a photo of bare soil',
  'a photo of a sky',
  'a photo of a building',
  'a photo of a road',
  'a photo of a vehicle',
  'a photo of an indoor room',
  'a photo of a piece of paper',
  'a photo of an unknown object',
];

export function buildTaxonomy() {
  const crops = CROPS.map((c, index) => ({
    id: c.id,
    name: c.name,
    aliases: c.aliases || [],
    look: c.look || '',
    index,
    diseases: [
      { id: HEALTHY.id, name: HEALTHY.name, cues: HEALTHY.cues, crop: c.id },
      ...c.diseases.map(([id, name, cues]) => ({ id, name, cues, crop: c.id })),
    ],
  }));
  const classMap = new Map();
  for (const crop of crops) {
    for (const d of crop.diseases) classMap.set(`${crop.id}/${d.id}`, { crop, disease: d });
  }
  return { crops, classMap };
}

export function countClasses() {
  const { crops, classMap } = buildTaxonomy();
  return { crops: crops.length, classes: classMap.size };
}

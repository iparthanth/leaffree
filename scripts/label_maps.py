"""Class folder -> taxonomy id maps for every downloaded dataset.

Keys are folder paths relative to the source root, or a leaf folder name.
Anything not listed here is skipped by scripts/build_dataset.py and printed in
.eval/combined/coverage.json, so a wrong or missing map is visible, never guessed.

Ids must exist in src/taxonomy.js (scripts/export-taxonomy.mjs writes
.eval/taxonomy.json for the check).
"""

# PlantVillage label name -> taxonomy id (same table as the app eval script).
PV_MAP = {
    'Apple___Apple_scab': 'apple/apple_scab',
    'Apple___Black_rot': 'apple/black_rot',
    'Apple___Cedar_apple_rust': 'apple/cedar_apple_rust',
    'Apple___healthy': 'apple/healthy',
    'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot': 'maize/gray_leaf_spot',
    'Corn_(maize)___Common_rust_': 'maize/common_rust',
    'Corn_(maize)___Northern_Leaf_Blight': 'maize/northern_leaf_blight',
    'Corn_(maize)___healthy': 'maize/healthy',
    'Grape___Black_rot': 'grape/black_rot',
    'Grape___Esca_(Black_Measles)': 'grape/esca',
    'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': 'grape/leaf_spot',
    'Grape___healthy': 'grape/healthy',
    'Orange___Haunglongbing_(Citrus_greening)': 'citrus/greening',
    'Pepper,_bell___Bacterial_spot': 'chilli/bacterial_leaf_spot',
    'Pepper,_bell___healthy': 'chilli/healthy',
    'Potato___Early_blight': 'potato/early_blight',
    'Potato___Late_blight': 'potato/late_blight',
    'Potato___healthy': 'potato/healthy',
    'Soybean___healthy': 'soybean/healthy',
    'Squash___Powdery_mildew': 'pumpkin/powdery_mildew',
    'Tomato___Bacterial_spot': 'tomato/bacterial_spot',
    'Tomato___Early_blight': 'tomato/early_blight',
    'Tomato___Late_blight': 'tomato/late_blight',
    'Tomato___Leaf_Mold': 'tomato/leaf_mold',
    'Tomato___Septoria_leaf_spot': 'tomato/septoria_leaf_spot',
    'Tomato___Spider_mites Two-spotted_spider_mite': 'tomato/spider_mite_damage',
    'Tomato___Target_Spot': 'tomato/target_spot',
    'Tomato___Tomato_Yellow_Leaf_Curl_Virus': 'tomato/yellow_leaf_curl',
    'Tomato___Tomato_mosaic_virus': 'tomato/mosaic_virus',
    'Tomato___healthy': 'tomato/healthy',
}

SOURCE_MAPS = {
    # RiceLeafs: the three classic rice leaf diseases.
    'rice': {
        'Bacterial leaf blight': 'rice/bacterial_leaf_blight',
        'Brown spot': 'rice/brown_spot',
        'Leaf smut': 'rice/leaf_smut',
    },
    # Field rice photos from the user's Google Drive folder (Original Images).
    # Tungro and healthy rice were not in the model before this set.
    'rice_field': {
        'Bacterial Leaf Blight': 'rice/bacterial_leaf_blight',
        'Brown Spot': 'rice/brown_spot',
        'Healthy Leaf': 'rice/healthy',
        'Tungro Virus': 'rice/tungro',
    },
    # Groundnut leaf dataset (CC BY 4.0). Nutrition deficiency is not a disease
    # class in this taxonomy, so it is skipped.
    'groundnut': {
        'early_leaf_spot': 'groundnut/early_leaf_spot',
        'early_leaf_spot_1': 'groundnut/early_leaf_spot',
        'late_leaf_spot': 'groundnut/late_leaf_spot',
        'late_leaf_spot_1': 'groundnut/late_leaf_spot',
        'late leaf spot': 'groundnut/late_leaf_spot',
        'rust': 'groundnut/rust',
        'rust_1': 'groundnut/rust',
        'early_rust_1': 'groundnut/rust',
        'healthy leaf': 'groundnut/healthy',
        'healthy_leaf_1': 'groundnut/healthy',
    },
    'cotton': {
        'bacterial_blight': 'cotton/bacterial_blight',
        'curl_virus': 'cotton/leaf_curl_virus',
        'healthy': 'cotton/healthy',
    },
    'sugarcane': {
        'RedRot': 'sugarcane/red_rot',
        'Rust': 'sugarcane/rust',
        'Yellow': 'sugarcane/yellow_leaf_disease',
        'Healthy': 'sugarcane/healthy',
    },
    # BananaLSD original photos. The set names its sigatoka class without the
    # colour; the photos come from Bangladesh fields, where yellow sigatoka is
    # the common form, so it is mapped to yellow_sigatoka.
    'banana': {
        'cordana': 'banana/cordana_leaf_spot',
        'sigatoka': 'banana/yellow_sigatoka',
        'healthy': 'banana/healthy',
    },
    # MangoLeafBD (aryashah2k). Cutting weevil and die back damage fruit and
    # wood, not the leaf classes in this taxonomy, so they are skipped.
    'mango': {
        'Anthracnose': 'mango/anthracnose',
        'Bacterial Canker': 'mango/bacterial_black_spot',
        'Powdery Mildew': 'mango/powdery_mildew',
        'Sooty Mould': 'mango/sooty_mould',
        'Gall Midge': 'mango/leaf_gall',
        'Healthy': 'mango/healthy',
    },
}

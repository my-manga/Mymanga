/** Couvertures qu'aucune source ouverte n'a, ou qu'elle a fausses : le fichier est dans public/couvertures/<isbn>.webp. */
export const HOSTED_COVERS: ReadonlySet<string> = new Set([
  "9782382882887", // The Gamer 4
  "9782382884560", // Solo Leveling 20
  "9782382884577", // Solo Leveling 21
  "9782382884584", // Solo Leveling 22
  "9782382884751", // Solo Leveling 23
  "9782811620509", // L'attaque des titans - Birth of Livaï 2
  "9782505062677", // Black Butler 20
  "9782505065456", // Black Butler 21
  "9782505066132", // Black Butler 22
  "9782505067771", // Black Butler 23
  "9782505068907", // Black Butler 24
  "9782820343987", // Black Clover 33
  "9782344000717", // Bleach 60
  "9782351420171", // Fullmetal Alchemist 1
  "9791032711194", // Jujutsu Kaisen 14
  "9791032711408", // Jujutsu Kaisen 15
  "9791032711811", // Jujutsu Kaisen 16
  "9791032711996", // Jujutsu Kaisen 17
  "9791032712993", // Jujutsu Kaisen 19
  "9791032716267", // Jujutsu Kaisen 25
  "9782344004319", // One Piece 72
  "9782382882870", // The Gamer 3
  "9791032715895", // Akane-banashi 8
  "9791032708002", // Beastars 16
  "9791032708224", // Beastars 17
  "9791032710791", // Beastars 20
  "9791032711132", // Beastars 21
  "9791032711392", // Beastars 22
  "9791032708101", // Bride Stories 13
  "9791032711842", // Bride Stories 14
  "9791032707982", // Darwin's Game 22
  "9791032710173", // Darwin's Game 23
  "9791032711347", // Darwin's Game 24
  "9791032712849", // Darwin's Game 25
  "9791032713167", // Darwin's Game 26
  "9791032711415", // Dead Mount Death Play 8
  "9791032712498", // Dead Mount Death Play 9
  "9791032712924", // Dead Mount Death Play 10
  "9791032717271", // Dragon Hunt Tribe 2
  "9791032707937", // Golden Kamui 22
  "9791032708231", // Golden Kamui 23
  "9791032711927", // Golden Kamui 26
  "9791032712733", // Golden Kamui 27
  "9791032716175", // Golden Kamui 31
  "9791032711651", // Issak 12
  "9791032713044", // Issak 13
  "9782372875219", // L'enfant et le maudit 10
  "9791032710951", // La danse du soleil et de la lune 1
  "9791032711330", // La danse du soleil et de la lune 2
  "9791032711743", // La danse du soleil et de la lune 3
  "9791032712740", // La danse du soleil et de la lune 4
  "9791032716786", // La danse du soleil et de la lune 7
  "9791032708170", // Les carnets de l'apothicaire 4
  "9791032710265", // Les carnets de l'apothicaire 6
  "9791032710777", // Les carnets de l'apothicaire 7
  "9791032711989", // Les carnets de l'apothicaire 10
  "9791032713228", // Les carnets de l'apothicaire 11
  "9791032708064", // Les liens du sang 9
  "9791032710357", // Les liens du sang 10
  "9791032712122", // Les liens du sang 12
  "9791032713242", // Les liens du sang 13
  "9791032716830", // Les liens du sang 16
  "9791032710388", // Les mémoires de Vanitas 10
  "9791032708088", // Lost Children 7
  "9791032710999", // Lost Children 8
  "9791032711422", // Lost Children 9
  "9791032712832", // Lost Children 10
  "9791032711866", // Lost Lad London 1
  "9791032713068", // Lost Lad London 2
  "9791032713273", // Lost Lad London 3
  "9782372876490", // Minuscule 10
  "9782372877091", // Minuscule 11
  "9782372877923", // Minuscule 12
  "9782372879019", // Minuscule 13
  "9791032708309", // My Hero Academia - Heroes Rising 1
  "9791032710821", // My Hero Academia - Smash 1
  "9791032711781", // My Hero Academia - Smash 3
  "9791032712085", // My Hero Academia - Smash 4
  "9791032713082", // My Hero Academia - Smash 5
  "9791032707685", // My Hero Academia - Team Up Mission 2
  "9791032710395", // My Hero Academia - Team Up Mission 3
  "9791032713174", // My Hero Academia - Team Up Mission 4
  "9791032706725", // ReLIFE 15
  "9791032712870", // Soloist in a cage 1
  "9791032713181", // Soloist in a cage 2
  "9791032711279", // Sweet Home 1
  "9791032711576", // Sweet Home 2
  "9791032711699", // Sweet Home 3
  "9791032711903", // Sweet Home 4
  "9791032712061", // Sweet Home 5
  "9791032717431", // Sweet Home 9
  "9791032707616", // The Killer Inside 5
  "9791032708187", // The Killer Inside 6
  "9791032710159", // The Killer Inside 7
  "9791032710968", // The Killer Inside 8
  "9791032711309", // The Killer Inside 9
  "9791032711712", // The Killer Inside 10
  "9791032712054", // The Killer Inside 11
  "9791032706589", // Tsugumi project 4
  "9791032712603", // Tsugumi project 5
  "9791032713150", // Tsugumi project 6
  "9791032708071", // Valkyrie Apocalypse 8
  "9791032710142", // Valkyrie Apocalypse 9
  "9791032710890", // Valkyrie Apocalypse 10
  "9791032711187", // Valkyrie Apocalypse 11
  "9791032711354", // Valkyrie Apocalypse 12
  "9791032711972", // Valkyrie Apocalypse 13
  "9791032712481", // Valkyrie Apocalypse 14
  "9791032713266", // Valkyrie Apocalypse 16
  "9791032713594", // Valkyrie Apocalypse 17
  "9791032716564", // Valkyrie Apocalypse 21
  "9791032708019", // Vigilante - My Hero Academia Illegals 11
  "9791032710128", // Vigilante - My Hero Academia Illegals 12
  "9791032711095", // Vigilante - My Hero Academia Illegals 13
  "9791032711873", // Vigilante - My Hero Academia Illegals 14
  "9791032713532", // Vigilante - My Hero Academia Illegals 15
  "9782505142034", // Death Note - Black Edition 7
  "9782820341167", // Chainsaw Man 10 (la BnF montre la couverture japonaise)
  "9782756057538", // Alice in Borderland 7
  "9782756060309", // Alice in Borderland 8
  "9782756065441", // Alice in Borderland 9
  "9782756076904", // Alice in Borderland 13
  "9782505060482", // Black Butler 17
  "9782820341266", // Black Clover 29
  "9782355922824", // Judge 1
  "9791032712696", // Jujutsu Kaisen 18
  "9782351429631", // Magi 16
  "9782351429648", // Magi 17
  "9782368521021", // Magi 18
  "9782811618193", // Seven Deadly Sins 7
  "9782351808764", // Sword Art Online - Aincrad 2
  "9782377170913", // Sword Art Online - Girls' Ops 1
  "9782377171064", // Sword Art Online - Girls' Ops 2
  "9782377171262", // Sword Art Online - Girls' Ops 3
  "9782377171460", // Sword Art Online - Girls' Ops 4
  "9782377172184", // Sword Art Online - Girls' Ops 5
  "9782377172528", // Sword Art Online - Girls' Ops 6
  "9782377174034", // Sword Art Online - Girls' Ops 7
  "9782377174508", // Sword Art Online - Girls' Ops 8
  "9782375060100", // Sword Art Online - Mother's Rosario 1
  "9782375060261", // Sword Art Online - Mother's Rosario 2
  "9782377170050", // Sword Art Online - Mother's Rosario 3
  "9782377171712", // Sword Art Online - Ordinal Scale 1
  "9782377171835", // Sword Art Online - Ordinal Scale 2
  "9782377172467", // Sword Art Online - Ordinal Scale 3
  "9782351809495", // Sword Art Online - Phantom Bullet 1
  "9782351809907", // Sword Art Online - Phantom Bullet 2
  "9782377170098", // Sword Art Online - Phantom Bullet 3
  "9782377175314", // Sword Art Online - Phantom Bullet 4
  "9782351809761", // Sword Art Online - Progressive 4
  "9782377170036", // Sword Art Online - Progressive 5
  "9782377170784", // Sword Art Online - Progressive 6
  "9782377171699", // Sword Art Online - Progressive 7
  "9782377174645", // Sword Art Online - Progressive, Scherzo of Deep Night 1
  "9782377174812", // Sword Art Online - Progressive, Scherzo of Deep Night 2
  "9782377175291", // Sword Art Online - Progressive, Scherzo of Deep Night 3
  "9782377173327", // Sword Art Online - Progressive, Transient Barcarolle 1
  "9782377171200", // Sword Art Online - Project Alicization 1
  "9782377172054", // Sword Art Online - Project Alicization 2
  "9782377173068", // Sword Art Online - Project Alicization 3
  "9782377173945", // Sword Art Online - Project Alicization 4
  "9782377174546", // Sword Art Online - Project Alicization 5
  "9782377171934", // Sword Art Online Alternative - Gun Gale Online 1
  "9782377172276", // Sword Art Online Alternative - Gun Gale Online 2
  "9782377172641", // Sword Art Online Alternative - Gun Gale Online 3
  "9782377174294", // Sword Art Online Alternative - Gun Gale Online 4
  "9782377172702", // Sword Art Online - Ordinal Scale 4
  "9782377173747", // Sword Art Online - Ordinal Scale 5
  "9782344071137", // One Piece 114
  "9791042023911", // One-Punch Man 36
  "9791043311758", // L'atelier des sorciers 16
  "9782505133940", // March comes in like a lion 18
  // Fiches de librairie, série par série.
  "9782355926945", "9782355927294", "9782355927423", "9782355927737", "9782355927966", "9782355928420", "9782355928680", "9782355928949", "9782355929144", // Animal Kingdom : 5, 6, 7, 8, 9, 11, 12, 13, 14
  "9782723423052", "9782723423069", "9782723424202", "9782723424219", "9782723426770", "9782723427869", "9782723428033", "9782723431552", // Astro Boy : 3, 4, 5, 6, 7, 8, 9, 11
  "9782377170005", "9782377170012", "9782377170111", "9782377170593", "9782377170920", "9782377171149", "9782377171439", "9782377171651", "9782377171965", "9782377172238", "9782377172726", "9782377173006", "9782377173693", "9782377174485", "9782377174690", "9782377175000", "9782377175642", "9782377176168", "9782377176748", "9782377177998", // Bungo Stray Dogs : 1, 2, 3, 5, 7, 8, 9, 10, 11, 12, 14, 15, 18, 20, 21, 22, 23, 24, 26, 27
  "9782809455694", "9782809460674", "9782809463064", "9782809464443", "9782809470000", // Cat's Eye, édition de 2015 : 5, 8, 9, 10, 13
  "9782811605827", "9782811616090", // Code Breaker : 6, 23
  "9791032704431", "9791032704417", "9791032706497", // Dead Mount Death Play : 1, 3, 5
  "9782505008408", "9782505008392", "9782505012078", // Deadman Wonderland : 2, 3, 7
  "9782359105186", "9782359105469", "9782359105476", "9791033505426", "9791033513469", "9791033513575", // Dofus : 22, 23, 24, 25, 28, 29
  "9782302013452", "9782302051157", // Dorohedoro : 9, 19
  "9782723449380", // Dragon Ball : 41
  "9782355926907", "9782355927409", "9782355927676", "9782355927812", "9782355927935", "9782355928031", "9782355928208", "9782355928260", "9782355928383", "9782355928499", "9782355928611", "9782355928819", "9782355928888", "9782355928987", "9782355929076", "9782355929175", "9782355929236", // Dragon Quest - Emblem of Roto : 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21
  "9782505003106", "9782505004080", "9782505004387", "9782505005179", // Eureka Seven : 3, 4, 5, 6
  "9782811615307", "9782811618780", // Fate Stay Night : 16, 17
  "9782820318169", "9782820318701", "9782820318954", "9782820326928", "9782820327062", "9782820320117", "9782820320124", "9782820320384", "9782820320391", "9782820321787", "9782820321794", // Gokusen : 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15
  "9782351422083", "9782351422090", "9782351422212", "9782351422229", "9782351422236", "9782351422243", "9782351422250", "9782351422267", "9782351422274", "9782351422281", "9782351422298", "9782351422304", "9782351422311", "9782351422328", "9782351422335", "9782351422342", "9782351422359", "9782351422366", "9782351422373", "9782351422380", "9782351422397", "9782351422403", "9782351422410", "9782351422427", "9782351422434", "9782351422441", "9782351422458", "9782351422465", // Hajime no Ippo : 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30
  "9782351424773", "9782351424803", "9782351424810", "9782351424827", "9782351424834", "9782351424889", "9782351424902", "9782351424919", // Hajime no Ippo, saison 2 : 2, 5, 6, 7, 8, 13, 15, 16
  "9782351427668", "9782351427675", "9782351427682", "9782351427699", "9782351427705", "9782351427880", "9782351427897", "9782351427903", "9782351427910", "9782351427927", "9782351427934", // Hajime no Ippo, saison 3 : 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21
  "9782368520239", "9782368520253", "9782368520260", "9782368520628", "9782368520635", "9782368520642", "9782368520659", "9782368520666", "9782368520673", "9782368520680", "9782368520697", "9782368520710", "9782368520727", "9782368520734", "9782368520741", "9782368520758", "9782368520765", "9782368520772", "9782368520789", // Hajime no Ippo, saison 4 : 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21
  "9782368524671", "9782368524688", "9782368524695", "9782368524701", "9782368524718", "9782368524725", "9782368524732", "9782368524749", "9782368524756", "9782368525807", "9782368525845", "9782368526286", "9782368526293", "9782368526309", // Hajime no Ippo, saison 5 : 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14
]);

/** Tirages promotionnels, avec un autocollant de prix ou l'image d'un supplément. On montre la couverture du tirage normal. */
export const PROMO_COVERS: ReadonlySet<string> = new Set([
  "9782344041420", "9782344041437", "9782344041444", // Bleach 1 à 3
  "9791042014209", "9791042014216", // Magi 1 et 2
  "9782818985946", // The Rising of the Shield Hero 1
  "9782351422014", // Fullmetal Alchemist 12, vendu avec le supplément « Gags en 4 cases »
]);

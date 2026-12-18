-- Référentiel employé : ajoute le sexe (H / F), demandé par le service RH pour produire des
-- indicateurs de mixité (proportion hommes / femmes par entité et par business unit) dans
-- l'onglet Pilotage. Nullable : un sexe inconnu reste à compléter par les RH.

ALTER TABLE employees ADD COLUMN IF NOT EXISTS sexe TEXT CHECK (sexe IN ('H', 'F'));

-- Pré-remplissage heuristique par prénom (les RH corrigeront les cas incertains) : on ne touche
-- qu'aux fiches sans sexe renseigné, et on ne décide que pour les prénoms fortement genrés.
-- Normalisation : premier terme du prénom (avant espace / tiret / apostrophe), minuscules,
-- accents retirés. Les prénoms ambigus (Adama, Mamy, Mamadi…) sont volontairement laissés NULL.
DO $$
DECLARE
  femmes TEXT[] := ARRAY[
    -- Afrique de l'Ouest / Guinée
    'mariama','mariam','mariame','fatoumata','fatou','fanta','aissatou','aissata','aicha','aissa',
    'kadiatou','kadija','khadija','hadja','hadiatou','aminata','oumou','oumoul','hawa','hawaou',
    'djenabou','djenab','ramatoulaye','ramata','saran','nene','binta','bintou','kesso','koumba',
    'salimatou','maimouna','rokia','rokiatou','kankou','nassou','safiatou','massira','taibou',
    'djariou','assiatou','halimatou','mahawa','mariatou','fatimata','neneh','sira','sadjo','djoulde',
    'mabinty','sanaba','gnalen','fatim',
    -- Prénoms français / arabes courants
    'marie','sophie','julie','nathalie','isabelle','sandrine','claire','anne','celine','laura',
    'emma','sarah','nadia','samira','yasmine','fatima','zeinab','zeynab','awa','adja','mame',
    'aya','ines','lea','camille','manon','chloe'
  ];
  hommes TEXT[] := ARRAY[
    -- Afrique de l'Ouest / Guinée
    'mamadou','mamoudou','ibrahima','ibrahim','ousmane','ousamane','alseny','alhassane','alhousseny',
    'sekou','lansana','alpha','mohamed','mohammed','abdoulaye','thierno','amadou','aboubacar','boubacar',
    'sidiki','fode','moussa','bangaly','kerfala','laye','naby','morlaye','elhadj','djibril','lamine',
    'karamo','karim','souleymane','saidou','sayon','facinet','facely','sory','cellou','diakaria',
    'bakary','fassou','foromo','gbamou','kalil','mandjou','mory','momo','oumar','yaya','younoussa',
    'sanoussy','sanoussi','tidiane','tafsir','daouda','sambou','saa','sadou','mamady','sidafa',
    'sekouba','bakar','abou','abdourahamane','abdoulrahmane','ismael','ismaila',
    'sulaymane','mandian','pepe','kolie','loua','cece','jean','pierre','paul','jacques',
    'michel','nicolas','david','thomas','laurent','olivier','philippe','eric','frederic','sebastien',
    'antoine','julien','alexandre'
  ];
  prenom_norm TEXT;
BEGIN
  -- Femmes
  UPDATE employees SET sexe = 'F'
  WHERE sexe IS NULL
    AND substring(
          lower(translate(trim(prenom), 'àâäéèêëîïôöûüçÀÂÄÉÈÊËÎÏÔÖÛÜÇ', 'aaaeeeeiioouucAAAEEEEIIOOUUC'))
          from '^[a-z]+'
        ) = ANY(femmes);
  -- Hommes
  UPDATE employees SET sexe = 'H'
  WHERE sexe IS NULL
    AND substring(
          lower(translate(trim(prenom), 'àâäéèêëîïôöûüçÀÂÄÉÈÊËÎÏÔÖÛÜÇ', 'aaaeeeeiioouucAAAEEEEIIOOUUC'))
          from '^[a-z]+'
        ) = ANY(hommes);
  RAISE NOTICE 'employees.sexe pré-rempli (reste NULL = à compléter par les RH)';
END $$;

CREATE INDEX IF NOT EXISTS idx_employees_sexe ON employees(sexe);

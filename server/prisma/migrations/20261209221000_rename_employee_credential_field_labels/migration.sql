UPDATE "EquipmentDetailField"
SET "name" = 'User Name'
WHERE "section" = 'employee-detail'
  AND LOWER(BTRIM("name")) = 'laptop name';

UPDATE "EquipmentDetailField"
SET "name" = 'User Password'
WHERE "section" = 'employee-detail'
  AND LOWER(BTRIM("name")) = 'laptop password';

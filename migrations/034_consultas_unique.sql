DELETE FROM nartalis_user_consultas a
USING nartalis_user_consultas b
WHERE a.user_id=b.user_id AND a.nregistro=b.nregistro
AND (a.consulted_at<b.consulted_at OR (a.consulted_at=b.consulted_at AND a.id<b.id));
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_consulta_med
ON nartalis_user_consultas(user_id,nregistro);

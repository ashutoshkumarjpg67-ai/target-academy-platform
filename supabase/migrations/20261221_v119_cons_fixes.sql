-- v119 cons fixes (21 Dec 2026) — DB par lag chuke hain, ye record hai.
-- Backup: private.ta_backup_cons_20261221_tests / _chapters
update public.tests set passing_percent = 40 where passing_percent = 33;
update public.tests set instant_feedback = true where status = 'published' and instant_feedback = false;
update public.chapters set name = 'Chapter 2 (New NCERT): पुष्पी पादपों में लैंगिक प्रजनन (Sexual Reproduction in Flowering Plants)' where id = 25;
update public.tests set title = 'Biology — पुष्पी पादपों में लैंगिक प्रजनन (Chapter 2) Test' where id = 20;

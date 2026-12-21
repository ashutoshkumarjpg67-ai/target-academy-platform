-- Target Academy — content fixes record (21 Dec 2026, full-scan ke baad)
-- Order: "sab theek karo marks hisaab समेत". Ye SQL live DB par 21 Dec 2026 ko
-- pehle hi lag chuka hai; ye file usi ka repo record hai (dobara chalana safe:
-- inserts guarded hain, replace/rtrim idempotent hain, koi answer key nahi badli).
-- Source: audit/fullfix-21dec/REPORT.md + sql/07_mismatch_move.sql + sql/08_expl_small.sql
-- (dono files ke aakhir wale verify SELECT yahan nahi rakhe gaye).
-- Baaki sql/ files record me nahi hain: 00/02/03/04/05/06/09/10/11 read-only
-- checks/dumps the, 01_backup.sql ne private.ta_backup_fullfix_20261221_* backup
-- tables banaye the (wo backup hai, migration nahi).
-- Nateeja (verify ke saath): chapter-mismatch memberships 110 -> 1
-- (q5949 bacha, uske chapter ka test 103 draft hai), naye published tests
-- Chemistry Chapter 7 (test 156) aur Chapter 10 (test 157), tests 97 -> 99,
-- test_questions 4313 -> 4296, total_marks sab recalc, keys changed = 0,
-- kisi attempt ke marks kam nahi hue. Hidden 100 duplicate copies/forensic
-- jaan-bujhkar wapas nahi dale gaye.

-- =====================================================================
-- Part 1 (07_mismatch_move.sql): chapter-mismatch memberships sahi chapter
-- ke published test me; Chemistry Ch.7/Ch.10 ke naye tests; total_marks recalc
-- =====================================================================
begin;
-- Chemistry Chapter 7 (67) aur Chapter 10 (69): chapter ka koi test nahi tha,
-- unke questions galat chapter tests me the. Pattern ke hisaab se naye published tests.
insert into public.tests (teacher_id,class_id,subject_id,chapter_id,title,instructions,duration_minutes,total_marks,negative_marking,passing_percent,shuffle_questions,shuffle_options,max_attempts,result_release,results_released,status,instant_feedback)
select 'b23b5657-3e6b-4cd2-93b2-44904d1b9d46',3,6,67,
 'Chemistry — p-ब्लॉक के तत्व (Chapter 7) Test',
 'Sabhi sawalon ke jawab do. Practice test hai, jawab turant dikhega.',
 99999,0,0,40,true,false,0,'immediate',true,'published',true
where not exists (select 1 from public.tests where chapter_id=67);
insert into public.tests (teacher_id,class_id,subject_id,chapter_id,title,instructions,duration_minutes,total_marks,negative_marking,passing_percent,shuffle_questions,shuffle_options,max_attempts,result_release,results_released,status,instant_feedback)
select 'b23b5657-3e6b-4cd2-93b2-44904d1b9d46',3,6,69,
 'Chemistry — हैलोएलकेन्स तथा हैलोऐरिन्स (Chapter 10) Test',
 'Sabhi sawalon ke jawab do. Practice test hai, jawab turant dikhega.',
 99999,0,0,40,true,false,0,'immediate',true,'published',true
where not exists (select 1 from public.tests where chapter_id=69);

-- Mismatched memberships ko sahi chapter ke published test me le jao
-- (sabse chhota published test id = main chapter test; Physics Ch.3 me test 14, BSEB 19 nahi).
-- Jiska sahi chapter test sirf draft hai (q5949 -> test 103 draft) wo chhoota nahi jayega.
with mism as (
  select distinct q.id as qid,
    (select t2.id from public.tests t2
      where t2.chapter_id=q.chapter_id and t2.status='published'
      order by t2.id limit 1) as target
  from public.test_questions tq
  join public.tests t on t.id=tq.test_id
  join public.questions q on q.id=tq.question_id
  where t.chapter_id is not null and q.chapter_id is distinct from t.chapter_id
)
insert into public.test_questions (test_id,question_id,sort_order,marks)
select m.target, m.qid,
  coalesce((select max(sort_order) from public.test_questions x where x.test_id=m.target),0)
    + row_number() over (partition by m.target order by m.qid),
  null
from mism m
where m.target is not null
  and not exists (select 1 from public.test_questions x where x.test_id=m.target and x.question_id=m.qid);

delete from public.test_questions tq
using public.tests t, public.questions q
where tq.test_id=t.id and tq.question_id=q.id
  and t.chapter_id is not null and q.chapter_id is distinct from t.chapter_id
  and exists (select 1 from public.tests t2
              where t2.chapter_id=q.chapter_id and t2.status='published');

-- total_marks recalc sab tests
update public.tests t set total_marks = coalesce((
  select sum(coalesce(tq.marks,q.marks)) from public.test_questions tq
  join public.questions q on q.id=tq.question_id where tq.test_id=t.id),0);
commit;

-- =====================================================================
-- Part 2 (08_expl_small.sql): explanation answer-letter/meta-note saaf,
-- trailing-comma options saaf, q5952 duplicate genotype option alag
-- (koi answer key nahi badli)
-- =====================================================================
begin;
-- 8 explanation answer-letter hatao, jawab text rakho (key koi nahi badli)
update questions set explanation=replace(explanation,'इसलिए उत्तर (B) Cl₂, H₂ है','इसलिए सही उत्तर Cl₂, H₂ है') where id=246;
update questions set explanation=replace(explanation,'इसलिए सही उत्तर (C) है','इसलिए सही उत्तर ''ठोस अवस्था में भी आयन रखता है'' है') where id=249;
update questions set explanation=replace(explanation,'इसलिए सही उत्तर (A) है','इसलिए सही उत्तर ''एक ग्राम समतुल्य'' है') where id=272;
update questions set explanation=replace(replace(explanation,'उत्तर (C) brother','सही उत्तर brother है'),'answer (C) brother','the correct answer is brother') where id=407;
update questions set explanation=replace(replace(explanation,'सही उत्तर (D) None of these है','सही उत्तर ''None of these'' है'),'the correct answer is (D) None of these','the correct answer is ''None of these''') where id=453;
update questions set explanation=replace(replace(explanation,'अतः सही विकल्प (C) है','अतः सही उत्तर ''अधिक चुम्बकशीलता तथा अधिक धारणशीलता'' है'),'hence (C) is correct','hence ''high permeability and high retentivity'' is correct') where id=799;
update questions set explanation=replace(replace(explanation,'अतः विकल्प (A) सही है','अतः सही उत्तर B_H = B cosδ है'),'Hence option (A) is correct','Hence the correct answer is B_H = B cosδ') where id=820;
update questions set explanation=replace(replace(explanation,'इसलिए दोनों (a) और (b) सही हैं','इसलिए दोनों कथन — 10⁵ डाइन और 1 kg m/s² — सही हैं'),'so both (a) and (b) are correct','so both statements — 10⁵ dyne and 1 kg m/s² — are correct') where id=877;
-- q248/249/272 meta-note "kitab ki kunji galat" hatao, padhai wala hissa rakho
update questions set explanation=replace(replace(explanation,' किताब में दिया 1.36 V उत्तर गलत है।',''),' and the book answer 1.36 V is wrong','') where id=248;
update questions set explanation=replace(replace(explanation,'नोट: किताब की कुंजी इस प्रश्न में गलत है — आयन केवल घोलने पर नहीं बनते, वे ठोस में पहले से उपस्थित रहते हैं।','ध्यान दें: आयन केवल घोलने पर नहीं बनते, वे ठोस में पहले से उपस्थित रहते हैं।'),' Note: the book''s key for this question is wrong.','') where id=249;
update questions set explanation=replace(replace(explanation,' नोट: किताब की कुंजी इस प्रश्न में गलत है।',''),' Note: the book''s key for this question is wrong.','') where id=272;
-- 3 options trailing comma saaf (key wahi)
update questions set options=(select jsonb_agg(case when o->>'key'='B' then jsonb_set(o,'{text}',to_jsonb(rtrim(rtrim(o->>'text'),' ,'))) else o end order by ord) from jsonb_array_elements(options) with ordinality as e(o,ord)) where id in (6363,6723);
update questions set options=(select jsonb_agg(case when o->>'key'='C' then jsonb_set(o,'{text}',to_jsonb(rtrim(rtrim(o->>'text'),' ,'))) else o end order by ord) from jsonb_array_elements(options) with ordinality as e(o,ord)) where id=6988;
-- q5952: Tt/tT ek hi genotype do options me; key C (tt) wahi, B ko alag galat option karo
update questions set options=(select jsonb_agg(case when o->>'key'='B' then jsonb_set(o,'{text}',to_jsonb('इनमें से कोई नहीं'::text)) else o end order by ord) from jsonb_array_elements(options) with ordinality as e(o,ord)) where id=5952 and correct_answer='["C"]'::jsonb;
commit;

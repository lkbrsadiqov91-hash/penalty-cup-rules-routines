import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from app.answer_matcher import check_answer, display_expected_answer  # noqa: E402


class MultilingualAnswerMatcherTests(unittest.TestCase):
    def test_forgiving_en_az_tr_normalization(self):
        corr = {
            "en": "blue tray|the blue tray|in the blue tray",
            "az": "mavi qaba|mavi qab",
            "tr": "mavi tepsiye|mavi kutuya",
        }
        self.assertTrue(check_answer("typed", "  BLUE TRAY! ", corr, lang="en"))
        self.assertTrue(check_answer("typed", "in the blue tray.", corr, lang="en"))
        self.assertTrue(check_answer("typed", "  Mavi Qaba, ", corr, lang="az"))
        self.assertTrue(check_answer("typed", "Mavi Tepsiye.", corr, lang="tr"))
        self.assertFalse(check_answer("typed", "red box", corr, lang="en"))
        self.assertEqual(display_expected_answer("typed", corr, "en"), "blue tray")

    def test_rule_or_routine_and_turkish_i(self):
        corr = {"en": "rule|a rule", "az": "qayda|sinif qaydası", "tr": "kural|sınıf kuralı"}
        self.assertTrue(check_answer("typed", "Rule.", corr, lang="en"))
        self.assertTrue(check_answer("typed", "  QAYDA! ", corr, lang="az"))
        self.assertTrue(check_answer("typed", "Sınıf Kuralı.", corr, lang="tr"))

        corr2 = {"en": "listen", "az": "dinlə|İndi dinlə", "tr": "dinle"}
        self.assertTrue(check_answer("typed", "İNDİ DİNLƏ!", corr2, lang="az"))

    def test_tf_and_mcq(self):
        self.assertTrue(check_answer("tf", "True", {"en": "True", "az": "True", "tr": "True"}, lang="en"))
        self.assertTrue(check_answer("tf", "doğru", {"en": "True", "az": "True", "tr": "True"}, lang="az"))
        self.assertFalse(check_answer("tf", "True", {"en": "False", "az": "False", "tr": "False"}, lang="en"))


class V3BackendAndPwaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.tmp_dir.name) / "test_v3_penalty.db"

        os.environ["DB_PATH"] = str(cls.db_path)
        os.environ["SUPABASE_URL"] = ""
        os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
        os.environ["APP_TIMEZONE"] = "Asia/Baku"

        from app import config as cfg
        from app import main as app_main
        from app.db import SQLiteStore

        cfg.settings = cfg.Settings()
        cls.store = SQLiteStore(cls.db_path)
        cls.store.ensure_seeded()
        app_main.store = cls.store
        cls.m = app_main

    @classmethod
    def tearDownClass(cls):
        cls.tmp_dir.cleanup()

    def test_01_pwa_assets_gitignore_and_3_languages(self):
        manifest = json.loads((ROOT_DIR / "static" / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["display"], "standalone")
        self.assertIn("Class Quest", manifest["name"])
        purposes = {ic.get("purpose") for ic in manifest["icons"]}
        self.assertIn("maskable", purposes)
        self.assertTrue((ROOT_DIR / "static" / "sw.js").exists())
        self.assertTrue((ROOT_DIR / "static" / "offline.html").exists())
        self.assertTrue((ROOT_DIR / "static" / "icons" / "icon-192.png").exists())
        self.assertTrue((ROOT_DIR / "static" / "icons" / "icon-512.png").exists())
        self.assertTrue((ROOT_DIR / "static" / "icons" / "icon-maskable-512.png").exists())
        self.assertTrue((ROOT_DIR / "static" / "icons" / "apple-touch-icon.png").exists())

        gitignore = (ROOT_DIR / ".gitignore").read_text(encoding="utf-8")
        self.assertIn(".env", gitignore)
        self.assertIn("data/", gitignore)

        i18n_js = (ROOT_DIR / "static" / "js" / "i18n.js").read_text(encoding="utf-8")
        self.assertIn("Please keep quiet in the classroom", i18n_js)
        self.assertIn("Zəhmət olmasa sakitliyə riayət edək", i18n_js)
        self.assertIn("Lütfen sessizliğe uyalım", i18n_js)

        html = (ROOT_DIR / "static" / "index.html").read_text(encoding="utf-8")
        self.assertIn('rel="manifest" href="/manifest.json"', html)
        self.assertIn('id="installAppBtn"', html)
        self.assertIn('id="iosInstallGuide"', html)
        self.assertIn('id="offlineBanner"', html)
        self.assertIn("arena.js", html)
        self.assertNotIn("pitch.js", html)
        self.assertIn('id="noiseDeviceSelect"', html)
        self.assertIn('id="noiseRawRms"', html)

        pack = self.m.get_offline_question_pack()
        self.assertEqual(len(pack["questions"]), 24)
        self.assertIn("correct_answer_i18n", pack["questions"][0])

        noise_js = (ROOT_DIR / "static" / "js" / "noise-meter.js").read_text(encoding="utf-8")
        self.assertIn("echoCancellation: false", noise_js)
        self.assertIn("noiseSuppression: false", noise_js)
        self.assertIn("autoGainControl: false", noise_js)
        self.assertIn("fftSize = 1024", noise_js)
        self.assertIn("smoothingTimeConstant = 0.25", noise_js)
        self.assertIn("getFloatTimeDomainData", noise_js)
        self.assertIn("enumerateDevices", noise_js)

        arena_js = (ROOT_DIR / "static" / "js" / "arena.js").read_text(encoding="utf-8")
        self.assertIn("pill.disabled = isLit", arena_js)
        self.assertIn("if (litZones.includes(zk)) {", arena_js)

    def test_02_default_noise_threshold_65_and_full_range(self):
        s = self.m.get_settings()
        self.assertEqual(s["noise_threshold"], 65)

        self.assertEqual(
            self.m.update_noise_threshold(self.m.NoiseThresholdIn(noise_threshold=0))["noise_threshold"],
            0,
        )
        self.assertEqual(
            self.m.update_noise_threshold(self.m.NoiseThresholdIn(noise_threshold=100))["noise_threshold"],
            100,
        )
        self.assertEqual(
            self.m.update_noise_threshold(self.m.NoiseThresholdIn(noise_threshold=65))["noise_threshold"],
            65,
        )

    def test_03_teacher_register_login_and_student_accounts(self):
        reg = self.m.register_teacher(
            self.m.TeacherRegisterIn(
                username="ms_leyla",
                display_name="Ms. Leyla",
                password="secret123",
            )
        )
        self.assertEqual(reg["role"], "teacher")
        self.__class__.teacher_token = reg["token"]
        self.__class__.teacher_sess = self.m.require_teacher_session(f"Bearer {self.teacher_token}")

        with self.assertRaises(HTTPException) as ctx:
            self.m.login_teacher(self.m.TeacherLoginIn(username="ms_leyla", password="wrong"))
        self.assertEqual(ctx.exception.status_code, 401)

        s1_res = self.m.teacher_create_student(
            self.m.StudentCreateIn(name="Aylin Mammadova", username="aylin5a", pin_code="4321"),
            sess=self.teacher_sess,
        )
        s1 = s1_res["student"]
        self.assertEqual(s1["username"], "aylin5a")
        self.assertEqual(s1["pin_code"], "4321")

        bulk = self.m.teacher_create_students_bulk(
            self.m.StudentBulkIn(names=["Murad Aliyev", "Zahra Hasanli"]),
            sess=self.teacher_sess,
        )
        self.assertEqual(bulk["count"], 2)

        upd = self.m.teacher_update_student(
            s1["id"],
            self.m.StudentUpdateIn(name="Aylin M.", reset_pin=True),
            sess=self.teacher_sess,
        )
        self.assertEqual(upd["student"]["name"], "Aylin M.")
        self.assertNotEqual(upd["student"]["pin_code"], "4321")

    def test_04_student_login_daily_shot_and_history(self):
        students = self.m.teacher_list_students(sess=self.teacher_sess)["students"]
        s1 = next(s for s in students if s["username"] == "aylin5a")
        s2 = next(s for s in students if s["username"] != "aylin5a")

        login1 = self.m.login_student(
            self.m.StudentLoginIn(username=s1["username"], password=s1["pin_code"])
        )
        self.assertTrue(login1["daily_available"])
        s1_sess = self.m.require_student_session(f"Bearer {login1['token']}")

        # Student 1 answers q-err-01 (blue tray) in English with punctuation & chooses 'kindness' crystal
        shot1 = self.m.attempt_daily_shot(
            self.m.DailyShotAttemptIn(
                question_id="q-err-01",
                submitted_answer="  In the Blue Tray! ",
                lang="en",
                focus_zone="kindness",
            ),
            sess=s1_sess,
        )
        self.assertTrue(shot1["scored_goal"])
        self.assertEqual(shot1["student"]["season_goals"], 1)
        self.assertIn("kindness", shot1["lit_zones"])
        self.assertFalse(shot1["daily_available"])

        with self.assertRaises(HTTPException) as dup_ctx:
            self.m.attempt_daily_shot(
                self.m.DailyShotAttemptIn(
                    question_id="q-err-02",
                    submitted_answer="help card",
                    lang="en",
                ),
                sess=s1_sess,
            )
        self.assertEqual(dup_ctx.exception.status_code, 409)

        login2 = self.m.login_student(
            self.m.StudentLoginIn(username=s2["username"], password=s2["pin_code"])
        )
        s2_sess = self.m.require_student_session(f"Bearer {login2['token']}")
        shot2 = self.m.attempt_daily_shot(
            self.m.DailyShotAttemptIn(
                question_id="q-err-21",
                submitted_answer="True",
                lang="en",
            ),
            sess=s2_sess,
        )
        self.assertFalse(shot2["scored_goal"])
        self.assertEqual(shot2["student"]["season_goals"], 0)
        self.assertEqual(shot2["student"]["season_attempts"], 1)

    def test_05_establishing_rules_question_bank_and_showcase(self):
        qs = self.m.teacher_list_questions(format="all", search="", sess=self.teacher_sess)["questions"]
        self.assertEqual(len(qs), 24)
        all_prompts = " ".join(q["prompt_i18n"]["en"] for q in qs)
        all_bank_text = " ".join(
            [q["prompt_i18n"]["en"] + " " + q["correct_answer_i18n"]["en"] for q in qs]
        ).lower()
        self.assertIn("blue tray", all_prompts.lower())
        self.assertIn("help card", all_prompts.lower())
        self.assertIn("do now", all_bank_text)
        self.assertIn("one person speaks at a time", all_prompts.lower())

        created = self.m.teacher_create_question(
            self.m.QuestionIn(
                format="typed",
                topic_i18n=self.m.I18nText(en="Classroom Rules", az="Sinif Qaydaları", tr=""),
                prompt_i18n=self.m.I18nText(
                    en="Core Value: Be kind, Be safe, ______.",
                    az="Əsas Dəyər: Mehriban ol, Təhlükəsiz ol, ______.",
                    tr="",
                ),
                correct_answer_i18n=self.m.I18nText(en="do your best", az="ən yaxşısını et", tr=""),
                explanation_i18n=self.m.I18nText(en="Our 3 core values guide every class.", az="", tr=""),
            ),
            sess=self.teacher_sess,
        )
        q_new = created["question"]
        self.assertEqual(q_new["prompt_i18n"]["tr"], "Core Value: Be kind, Be safe, ______.")

        students = self.m.teacher_list_students(sess=self.teacher_sess)["students"]
        target = students[-1]
        ok = self.m.showcase_shot(
            self.m.ShowcaseShotIn(
                student_id=target["id"],
                question_id=q_new["id"],
                submitted_answer="Do your best!",
                lang="en",
                count_towards_season=True,
            ),
            sess=self.teacher_sess,
        )
        self.assertTrue(ok["persisted_to_season"])
        self.assertEqual(ok["student"]["season_goals"], 1)


if __name__ == "__main__":
    unittest.main()

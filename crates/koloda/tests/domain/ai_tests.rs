use std::collections::BTreeMap;

use koloda::domain::ai::{AIProfile, AISecrets};
use serde_json::{json, Value};

use crate::common::cases::rule_cases;

const TEST_CREATED_AT: i64 = 1_767_225_600_000;

#[test]
fn test_ai_secrets_validate_for_storage_rejects_optional_api_key() {
    let secrets = AISecrets::Ollama {
        base_url: "http://localhost:11434".to_string(),
        api_key: Some("local-key".to_string()),
    };

    let result = secrets.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.api-key");
}

#[test]
fn test_ai_secrets_validate_for_storage_accepts_redacted_openrouter() {
    let secrets = AISecrets::OpenRouter { api_key: None };

    secrets.validate_for_storage().unwrap();
}

#[test]
fn test_openrouter_input_rejects_whitespace_only_api_key() {
    let secrets = AISecrets::OpenRouter {
        api_key: Some("  ".to_string()),
    };

    let result = secrets.validate_for_input();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.api-key");
}

#[test]
fn test_ollama_validate_empty_base_url_fails() {
    let secrets = AISecrets::Ollama {
        base_url: "".to_string(),
        api_key: None,
    };

    let result = secrets.validate_for_input();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.base-url");
}

#[test]
fn test_lmstudio_validate_ok_with_optional_api_key() {
    let secrets = AISecrets::LmStudio {
        base_url: "http://localhost:1234".to_string(),
        api_key: None,
    };

    secrets.validate_for_input().unwrap();
}

#[test]
fn test_lmstudio_validate_empty_base_url_fails() {
    let secrets = AISecrets::LmStudio {
        base_url: "  ".to_string(),
        api_key: Some("key".to_string()),
    };

    let result = secrets.validate_for_input();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.base-url");
}

#[test]
fn test_openai_compatible_key_is_optional_on_input_and_rejected_in_storage() {
    let keyless = AISecrets::OpenaiCompatible {
        base_url: "http://localhost:8000/v1".to_string(),
        api_key: None,
        headers: BTreeMap::new(),
        model_ids: Vec::new(),
    };
    keyless.validate_for_input().unwrap();

    let keyed = AISecrets::OpenaiCompatible {
        base_url: "http://localhost:8000/v1".to_string(),
        api_key: Some("sk-local".to_string()),
        headers: BTreeMap::new(),
        model_ids: Vec::new(),
    };
    keyed.validate_for_input().unwrap();
    assert_eq!(
        keyed.validate_for_storage().unwrap_err().code,
        "validation.settings-ai.providers.api-key"
    );
}

#[test]
fn test_openai_compatible_header_rules() {
    for case in rule_cases("ai-secrets.json", "headers") {
        let payload =
            json!({ "provider": "openaiCompatible", "baseUrl": "http://localhost:8000/v1", "headers": case.input });
        let outcome =
            case.parse_and_observe::<AISecrets>(payload, |secrets| secrets.validate_for_input().map(|()| Value::Null));
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

// WHY: storage refuses any stored header value, an accepted divergence from web, so these cases hold names alone.
#[test]
fn test_openai_compatible_stored_header_rules() {
    for case in rule_cases("ai-secrets.json", "stored-headers") {
        let payload =
            json!({ "provider": "openaiCompatible", "baseUrl": "http://localhost:8000/v1", "headers": case.input });
        let outcome = case
            .parse_and_observe::<AISecrets>(payload, |secrets| secrets.validate_for_storage().map(|()| Value::Null));
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

#[test]
fn test_openai_compatible_model_id_rules() {
    for case in rule_cases("ai-secrets.json", "model-ids") {
        let payload =
            json!({ "provider": "openaiCompatible", "baseUrl": "http://localhost:8000/v1", "modelIds": case.input });
        let outcome =
            case.parse_and_observe::<AISecrets>(payload, |secrets| secrets.validate_for_input().map(|()| Value::Null));
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

// WHY: the rule cases run on input; storage must hold the same rule, since every `ai` write revalidates stored profiles.
#[test]
fn test_openai_compatible_storage_rejects_a_repeated_model_id() {
    let secrets = AISecrets::OpenaiCompatible {
        base_url: "http://localhost:8000/v1".to_string(),
        api_key: None,
        headers: BTreeMap::new(),
        model_ids: vec!["gpt-4o".to_string(), "gpt-4o".to_string()],
    };

    assert_eq!(
        secrets.validate_for_storage().unwrap_err().code,
        "validation.settings-ai.providers.model-ids"
    );
}

#[test]
fn test_openai_compatible_storage_keeps_header_names_and_rejects_values() {
    let named = |value: Option<&str>| AISecrets::OpenaiCompatible {
        base_url: "http://localhost:8000/v1".to_string(),
        api_key: None,
        headers: BTreeMap::from([("X-Api-Key".to_string(), value.map(str::to_string))]),
        model_ids: Vec::new(),
    };

    named(None).validate_for_storage().unwrap();
    assert_eq!(
        named(Some("secret")).validate_for_storage().unwrap_err().code,
        "validation.settings-ai.providers.headers"
    );
}

#[test]
fn test_resolve_header_values_keeps_removes_and_sets() {
    let stored = BTreeMap::from([
        ("X-Kept".to_string(), "kept".to_string()),
        ("X-Dropped".to_string(), "dropped".to_string()),
        ("X-Replaced".to_string(), "old".to_string()),
    ]);
    let incoming = BTreeMap::from([
        ("X-Kept".to_string(), None),
        ("X-Replaced".to_string(), Some("new".to_string())),
        ("X-Added".to_string(), Some("added".to_string())),
    ]);

    assert_eq!(
        AISecrets::resolve_header_values(&incoming, &stored).unwrap(),
        BTreeMap::from([
            ("X-Added".to_string(), "added".to_string()),
            ("X-Kept".to_string(), "kept".to_string()),
            ("X-Replaced".to_string(), "new".to_string()),
        ])
    );
}

#[test]
fn test_resolve_header_values_rejects_a_kept_name_with_no_stored_value() {
    let incoming = BTreeMap::from([("X-Missing".to_string(), None)]);

    assert_eq!(
        AISecrets::resolve_header_values(&incoming, &BTreeMap::new())
            .unwrap_err()
            .code,
        "validation.settings-ai.providers.headers"
    );
}

// WHY: Ollama, LmStudio, and OpenaiCompatible share the same `z.url()` twin; one table covers
// every base-URL provider so a parse-guard regression cannot hide on only one arm.
type LocalProviderRow = (&'static str, fn(String) -> AISecrets);
const LOCAL_PROVIDER_ROWS: &[LocalProviderRow] = &[
    ("ollama", |base_url| AISecrets::Ollama {
        base_url,
        api_key: None,
    }),
    ("lmstudio", |base_url| AISecrets::LmStudio {
        base_url,
        api_key: None,
    }),
    ("openaiCompatible", |base_url| AISecrets::OpenaiCompatible {
        base_url,
        api_key: None,
        headers: BTreeMap::new(),
        model_ids: Vec::new(),
    }),
];

#[test]
fn test_local_providers_input_rejects_non_url_base_url() {
    for &(provider, build) in LOCAL_PROVIDER_ROWS {
        let result = build("not-a-url".to_string()).validate_for_input();
        assert_eq!(
            result.unwrap_err().code,
            "validation.settings-ai.providers.base-url",
            "{provider} validate_for_input must reject a non-URL baseUrl"
        );
    }
}

#[test]
fn test_local_providers_storage_rejects_non_url_base_url() {
    // WHY: The stored path shares the input rule — schemas are migrated, so there is
    // no legacy empty exception to tolerate.
    for bad_base_url in ["", "not-a-url"] {
        for &(provider, build) in LOCAL_PROVIDER_ROWS {
            let result = build(bad_base_url.to_string()).validate_for_storage();
            assert_eq!(
                result.unwrap_err().code,
                "validation.settings-ai.providers.base-url",
                "{provider} validate_for_storage must reject a non-URL baseUrl"
            );
        }
    }
}

// WHY: These variants share an identical single-field `{ api_key }` payload, so their
// accept/reject contracts collapse into one table; `openrouter` mirrors the input rules
// but anchors the storage-redaction cases, so its tests stay explicit above.
type KeyedProviderRow = (&'static str, &'static str, fn(Option<String>) -> AISecrets);
const KEYED_PROVIDER_ROWS: &[KeyedProviderRow] = &[
    ("openai", "openai-secret", |api_key| AISecrets::OpenAi { api_key }),
    ("deepseek", "deepseek-secret", |api_key| AISecrets::DeepSeek { api_key }),
    ("opencodeGo", "go-secret", |api_key| AISecrets::OpencodeGo { api_key }),
    ("opencodeZen", "zen-secret", |api_key| AISecrets::OpencodeZen {
        api_key,
    }),
    ("ollamaCloud", "cloud-secret", |api_key| AISecrets::OllamaCloud {
        api_key,
    }),
    ("anthropic", "anthropic-secret", |api_key| AISecrets::Anthropic {
        api_key,
    }),
    ("xai", "xai-secret", |api_key| AISecrets::Xai { api_key }),
    ("vercel", "vercel-secret", |api_key| AISecrets::Vercel { api_key }),
];

#[test]
fn test_keyed_providers_require_non_blank_api_key() {
    for &(provider, secret, build) in KEYED_PROVIDER_ROWS {
        let secrets = build(Some(secret.to_string()));
        secrets.validate_for_input().unwrap();
        assert_eq!(secrets.provider(), provider, "{provider} reports its provider id");
        assert_eq!(secrets.api_key(), Some(secret), "{provider} exposes its stored key");

        for api_key in [None, Some("  ".to_string())] {
            let result = build(api_key).validate_for_input();
            // WHY: absent and whitespace-only keys funnel through the same trimmed check,
            // so both rejections surface `validation.settings-ai.providers.api-key`.
            assert_eq!(
                result.unwrap_err().code,
                "validation.settings-ai.providers.api-key",
                "{provider} must reject a missing or blank apiKey"
            );
        }
    }
}

#[test]
fn test_ai_secrets_invalid_provider_fails() {
    let json = r#"{
        "provider": "unknown",
        "apiKey": "value"
    }"#;

    let result: Result<AISecrets, _> = serde_json::from_str(json);
    assert!(result.is_err(), "Should fail for unsupported provider");
}

#[test]
fn test_openrouter_input_accepts_api_key() {
    let secrets = AISecrets::OpenRouter {
        api_key: Some("key-123".to_string()),
    };

    secrets.validate_for_input().unwrap();
}

#[test]
fn test_ai_profile_validate_for_storage_rejects_plaintext_api_key() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: Some("Main profile".to_string()),
        secrets: AISecrets::OpenRouter {
            api_key: Some("key-123".to_string()),
        },
        has_secrets: true,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.api-key");
}

#[test]
fn test_ai_profile_validate_ok_without_secrets() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000002".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    profile.validate_for_storage().unwrap();
}

#[test]
fn test_ai_profile_validate_empty_id_fails() {
    let profile = AIProfile {
        id: "".to_string(),
        title: Some("Profile".to_string()),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.id");
}

#[test]
fn test_ai_profile_validate_hyphenless_uuid_id_fails() {
    // WHY: `uuid::Uuid::parse_str` accepts this hyphenless form; the hand-rolled twin of
    // TS `z.uuid()` (strict 8-4-4-4-12) must reject it, so this pin fails on any
    // regression back to the crate parser or to an empty-only id check.
    let profile = AIProfile {
        id: "01900000000070008000000000000001".to_string(),
        title: Some("Profile".to_string()),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.id");
}

#[test]
fn test_ai_profile_validate_non_uuid_id_fails_for_storage() {
    let profile = AIProfile {
        id: "not-a-uuid".to_string(),
        title: Some("Profile".to_string()),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.settings-ai.providers.id");
}

#[test]
fn test_ai_profile_validate_uuidv7_id_ok() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: Some("Profile".to_string()),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    profile.validate_for_storage().unwrap();
}

#[test]
fn test_ai_profile_validate_title_too_long_fails() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000003".to_string(),
        title: Some("a".repeat(129)),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.common.title.too-long");
}

#[test]
fn test_ai_profile_validate_title_max_length_in_cyrillic_ok() {
    // 128 Cyrillic chars are 256 UTF-8 bytes — byte counting would reject the
    // title the TS zod mirror (UTF-16 units) accepts.
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000005".to_string(),
        title: Some("ф".repeat(128)),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    profile.validate_for_storage().unwrap();
}

#[test]
fn test_ai_profile_validate_title_one_past_max_length_in_cyrillic_fails() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000006".to_string(),
        title: Some("ф".repeat(129)),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.common.title.too-long");
}

#[test]
fn test_ai_profile_validate_whitespace_only_title_ok() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000008".to_string(),
        title: Some("   ".to_string()),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    profile.validate_for_storage().unwrap();
}

#[test]
fn test_ai_profile_validate_title_max_length_in_emoji_fails() {
    // 64 emoji are 128 UTF-16 units (2 per astral char), 65 are 130 — char counting
    // would accept the title the TS zod mirror (UTF-16 units) rejects.
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000007".to_string(),
        title: Some("🦀".repeat(65)),
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(result.unwrap_err().code, "validation.common.title.too-long");
}

#[test]
fn test_ai_profile_deserialization_accepts_iso_string_for_created_at() {
    let data = serde_json::json!({
        "id": "profile-1",
        "secrets": { "provider": "openrouter", "apiKey": null },
        "hasSecrets": false,
        "createdAt": "2026-01-01T00:00:00Z"
    });

    let profile: AIProfile = serde_json::from_value(data).expect("ISO string for createdAt should deserialize");
    assert_eq!(profile.created_at, TEST_CREATED_AT);
    assert_eq!(profile.whitelist_model_ids, None);
}

#[test]
fn test_ai_profile_serialization_omits_unset_whitelist() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let serialized = serde_json::to_value(&profile).expect("profile should serialize");
    assert!(
        serialized.get("whitelistModelIds").is_none(),
        "unset whitelist must be omitted so older rows stay unchanged"
    );
}

#[test]
fn test_ai_profile_validate_ok_with_whitelist() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: Some(vec!["openai/gpt-4".to_string()]),
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    profile.validate_for_storage().unwrap();
}

#[test]
fn test_ai_profile_validate_empty_whitelist_model_id_fails() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: Some(vec!["".to_string()]),
        image_input_model_ids: None,
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(
        result.unwrap_err().code,
        "validation.settings-ai.profiles.whitelist-model-ids"
    );
}

#[test]
fn test_ai_profile_validate_empty_image_input_model_id_fails() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: Some(vec!["".to_string()]),
        pdf_input_model_ids: None,
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(
        result.unwrap_err().code,
        "validation.settings-ai.profiles.image-input-model-ids"
    );
}

#[test]
fn test_ai_profile_validate_empty_pdf_input_model_id_fails() {
    let profile = AIProfile {
        id: "01900000-0000-7000-8000-000000000001".to_string(),
        title: None,
        secrets: AISecrets::OpenRouter { api_key: None },
        has_secrets: false,
        whitelist_model_ids: None,
        image_input_model_ids: Some(vec!["local/vision".to_string()]),
        pdf_input_model_ids: Some(vec!["".to_string()]),
        created_at: TEST_CREATED_AT,
    };

    let result = profile.validate_for_storage();
    assert_eq!(
        result.unwrap_err().code,
        "validation.settings-ai.profiles.pdf-input-model-ids"
    );
}

#[test]
fn test_update_profile_data_whitelist_patch_states() {
    use koloda::domain::ai::UpdateProfileData;

    let omitted: UpdateProfileData =
        serde_json::from_value(serde_json::json!({ "id": "profile-1" })).expect("omitted whitelist should deserialize");
    assert_eq!(omitted.whitelist_model_ids, None);

    let cleared: UpdateProfileData = serde_json::from_value(serde_json::json!({
        "id": "profile-1",
        "whitelistModelIds": null
    }))
    .expect("null whitelist should deserialize");
    assert_eq!(cleared.whitelist_model_ids, Some(None));

    let set: UpdateProfileData = serde_json::from_value(serde_json::json!({
        "id": "profile-1",
        "whitelistModelIds": ["openai/gpt-4"]
    }))
    .expect("array whitelist should deserialize");
    assert_eq!(set.whitelist_model_ids, Some(Some(vec!["openai/gpt-4".to_string()])));
}

#[test]
fn ai_secrets_provider_tags_match_ts_registry() {
    use koloda::domain::ai::AISecrets;

    // INVARIANT: TS↔Rust twin (agents/TESTING.md) — the serialized `provider`
    // tags must stay in sync with the TS registry keys pinned in
    // `libs/ai/src/lib/provider-registry.test.ts`. Adding a provider requires
    // touching both pins (agents/ADD-AI-PROVIDER.md).
    let variants = [
        AISecrets::OpenAi { api_key: None },
        AISecrets::DeepSeek { api_key: None },
        AISecrets::OpenRouter { api_key: None },
        AISecrets::Ollama {
            base_url: "http://localhost".into(),
            api_key: None,
        },
        AISecrets::LmStudio {
            base_url: "http://localhost".into(),
            api_key: None,
        },
        AISecrets::OpencodeGo { api_key: None },
        AISecrets::OpencodeZen { api_key: None },
        AISecrets::OllamaCloud { api_key: None },
        AISecrets::Anthropic { api_key: None },
        AISecrets::Xai { api_key: None },
        AISecrets::Vercel { api_key: None },
        AISecrets::OpenaiCompatible {
            base_url: "http://localhost".into(),
            api_key: None,
            headers: BTreeMap::new(),
            model_ids: Vec::new(),
        },
    ];

    let mut tags: Vec<String> = variants
        .iter()
        .map(|variant| {
            let value = serde_json::to_value(variant).expect("AISecrets serializes");
            value
                .get("provider")
                .and_then(|tag| tag.as_str())
                .expect("tagged enum carries a provider tag")
                .to_string()
        })
        .collect();
    tags.sort();

    assert_eq!(
        tags,
        vec![
            "anthropic".to_string(),
            "deepseek".to_string(),
            "lmstudio".to_string(),
            "ollama".to_string(),
            "ollamaCloud".to_string(),
            "openai".to_string(),
            "openaiCompatible".to_string(),
            "opencodeGo".to_string(),
            "opencodeZen".to_string(),
            "openrouter".to_string(),
            "vercel".to_string(),
            "xai".to_string(),
        ]
    );
}

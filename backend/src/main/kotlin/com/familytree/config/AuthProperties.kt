package com.familytree.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration
import java.net.URI

@ConfigurationProperties("app.auth")
class AuthProperties(
    val jwtSecret: String,
    val issuer: String = "family-tree-api",
    val audience: String = "family-tree-web",
    val accessTokenTtl: Duration = Duration.ofMinutes(10),
    val refreshTokenTtl: Duration = Duration.ofDays(30),
    val refreshCookieSecure: Boolean = false,
    val frontendUrl: String = "http://localhost:5173",
    val google: OAuthProviderProperties = OAuthProviderProperties(),
    val facebook: OAuthProviderProperties = OAuthProviderProperties(),
)

class OAuthProviderProperties(
    val clientId: String? = null,
    val clientSecret: String? = null,
) {
    fun isConfigured(): Boolean = !clientId.isNullOrBlank() && !clientSecret.isNullOrBlank()
}

@ConfigurationProperties("app.cors")
data class CorsProperties(
    val allowedOrigins: List<String> = listOf("http://localhost:5173"),
)

@ConfigurationProperties("app.mail")
data class AccountMailProperties(
    val enabled: Boolean = false,
    val from: String = "noreply@familytree.local",
    val verificationTokenTtl: Duration = Duration.ofHours(24),
    val passwordTokenTtl: Duration = Duration.ofMinutes(30),
    val provider: MailProvider = MailProvider.MAILPIT,
    val timeout: Duration = Duration.ofSeconds(5),
    val mailpit: MailpitApiProperties = MailpitApiProperties(),
    val brevo: BrevoApiProperties = BrevoApiProperties(),
) {
    init {
        require(!timeout.isZero && !timeout.isNegative) { "Account email timeout must be positive" }
        if (enabled && provider == MailProvider.BREVO) {
            require(brevo.apiKey.isNotBlank()) { "BREVO_API_KEY is required for Brevo email delivery" }
            require(brevo.apiKey.none { it == '\r' || it == '\n' }) { "BREVO_API_KEY must be a single line" }
        }
        require(mailpit.sendUrl.scheme in setOf("http", "https") && mailpit.sendUrl.host != null
            && mailpit.sendUrl.userInfo == null && mailpit.sendUrl.query == null && mailpit.sendUrl.fragment == null) {
            "MAILPIT_API_URL must be an HTTP(S) URL without credentials, query parameters, or a fragment"
        }
    }
}

enum class MailProvider { MAILPIT, BREVO }

data class MailpitApiProperties(val sendUrl: URI = URI.create("http://localhost:8025/api/v1/send"))

class BrevoApiProperties(val apiKey: String = "") {
    override fun toString(): String = "BrevoApiProperties(apiKey=[REDACTED])"
}

package com.familytree

import com.familytree.repository.AppUserRepository
import com.familytree.repository.AccountActionTokenRepository
import com.familytree.exception.EmailDeliveryException
import com.familytree.service.EmailApiSender
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.web.client.RestClient
import org.testcontainers.containers.GenericContainer
import org.testcontainers.junit.jupiter.Container
import org.testcontainers.junit.jupiter.Testcontainers
import org.testcontainers.postgresql.PostgreSQLContainer
import tools.jackson.databind.ObjectMapper
import java.util.UUID
import org.mockito.ArgumentMatchers.anyString
import org.mockito.Mockito.doThrow

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class EmailDeliveryIntegrationTests @Autowired constructor(
    private val mockMvc: MockMvc,
    private val objectMapper: ObjectMapper,
    private val users: AppUserRepository,
    private val tokens: AccountActionTokenRepository,
) {
    @MockitoSpyBean
    private lateinit var emailSender: EmailApiSender

    class MailpitContainer : GenericContainer<MailpitContainer>("axllent/mailpit:v1.27")

    companion object {
        @Container
        @JvmStatic
        val postgres = PostgreSQLContainer("postgres:17-alpine")

        // Expose only HTTP: this test cannot deliver email to Mailpit using SMTP.
        @Container
        @JvmStatic
        val mailpit = MailpitContainer().withExposedPorts(8025)

        @DynamicPropertySource
        @JvmStatic
        fun properties(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url", postgres::getJdbcUrl)
            registry.add("spring.datasource.username", postgres::getUsername)
            registry.add("spring.datasource.password", postgres::getPassword)
            registry.add("app.mail.enabled") { true }
            registry.add("app.mail.provider") { "mailpit" }
            registry.add("app.mail.mailpit.send-url") { "http://${mailpit.host}:${mailpit.getMappedPort(8025)}/api/v1/send" }
            registry.add("app.auth.frontend-url") { "http://localhost:5173" }
        }
    }

    @AfterEach
    fun clean() {
        users.deleteAll()
    }

    @Test
    fun `registration verification reset and password change deliver usable emails over HTTP`() {
        val email = "http-email-${UUID.randomUUID()}@example.test"
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf(
                "email" to email, "password" to "original-password", "firstName" to "API", "lastName" to "Email",
            )),
        )).andExpect(status().isAccepted)
        val verification = emailBody(email, "Verify your Family Tree email")
        assertTrue(verification.contains("http://localhost:5173/verify-email#token="))
        mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("token" to token(verification))),
        )).andExpect(status().isOk)

        mockMvc.perform(post("/api/auth/password/forgot").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email)),
        )).andExpect(status().isOk)
        val reset = emailBody(email, "Reset your Family Tree password")
        assertTrue(reset.contains("http://localhost:5173/reset-password#token="))
        resetPassword(token(reset), "replacement-password")
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "original-password")),
        )).andExpect(status().isUnauthorized)
        val login = mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "replacement-password")),
        )).andExpect(status().isOk).andReturn()
        val accessToken = objectMapper.readTree(login.response.contentAsString)["accessToken"].asText()
        mockMvc.perform(post("/api/auth/me/password-change-request").header("Authorization", "Bearer $accessToken")
            .contentType(MediaType.APPLICATION_JSON).content("""{"currentPassword":"replacement-password"}"""))
            .andExpect(status().isOk)
        resetPassword(token(emailBody(email, "Confirm your Family Tree password change")), "changed-password")
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "changed-password")),
        )).andExpect(status().isOk)
    }

    private fun resetPassword(token: String, password: String) {
        mockMvc.perform(post("/api/auth/password/reset").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("token" to token, "newPassword" to password)),
        )).andExpect(status().isOk)
    }

    @Test
    fun `unverified login can resend verification and only the new link activates the account`() {
        val email = "resend-email-${UUID.randomUUID()}@example.test"
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf(
                "email" to email, "password" to "original-password", "firstName" to "Resend", "lastName" to "Email",
            )),
        )).andExpect(status().isAccepted)
        val original = emailBody(email, "Verify your Family Tree email")
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "wrong-password")),
        )).andExpect(status().isUnauthorized).andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "original-password")),
        )).andExpect(status().isUnauthorized).andExpect(jsonPath("$.code").value("EMAIL_NOT_VERIFIED"))
        mockMvc.perform(post("/api/auth/verification/resend").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email)),
        )).andExpect(status().isOk)
        val resent = emailBody(email, "Verify your Family Tree email", excludingBody = original)
        assertNotEquals(token(original), token(resent))
        mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("token" to token(original))),
        )).andExpect(status().isUnauthorized)
        mockMvc.perform(post("/api/auth/verify-email").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("token" to token(resent))),
        )).andExpect(status().isOk)
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf("email" to email, "password" to "original-password")),
        )).andExpect(status().isOk)
    }

    @Test
    fun `failed delivery returns a safe response and rolls back registration and its verification token`() {
        doThrow(EmailDeliveryException()).`when`(emailSender).send(anyString(), anyString(), anyString())
        val email = "failed-email-${UUID.randomUUID()}@example.test"
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(
            objectMapper.writeValueAsString(mapOf(
                "email" to email, "password" to "original-password", "firstName" to "API", "lastName" to "Email",
            )),
        )).andExpect(status().isServiceUnavailable)
            .andExpect(jsonPath("$.code").value("EMAIL_DELIVERY_FAILED"))
            .andExpect(jsonPath("$.message").value("Account email delivery is temporarily unavailable"))
        assertFalse(users.existsByNormalizedEmail(email))
        assertEquals(0L, tokens.count())
    }

    private fun token(body: String): String = Regex("#token=([A-Za-z0-9_-]+)").find(body)?.groupValues?.get(1)
        ?: error("Email is missing its account action link")

    private fun emailBody(email: String, subject: String, excludingBody: String? = null): String {
        val client = RestClient.create("http://${mailpit.host}:${mailpit.getMappedPort(8025)}")
        repeat(20) {
            val messages = objectMapper.readTree(client.get().uri("/api/v1/messages").retrieve().body(String::class.java))["messages"]
            val matches = messages.filter { it["Subject"].asText() == subject && it["To"].toString().contains(email) }
            for (message in matches) {
                val detail = client.get().uri("/api/v1/message/{id}", message["ID"].asText()).retrieve().body(String::class.java)
                val body = objectMapper.readTree(detail)["Text"].asText()
                if (body != excludingBody) return body
            }
            Thread.sleep(100)
        }
        error("Expected account email did not reach Mailpit")
    }
}

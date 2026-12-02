package com.familytree

import com.familytree.config.AccountMailProperties
import com.familytree.config.AuthProperties
import com.familytree.config.BrevoApiProperties
import com.familytree.config.MailProvider
import com.familytree.config.MailpitApiProperties
import com.familytree.exception.EmailDeliveryException
import com.familytree.service.AccountMailService
import com.familytree.service.EmailApiSender
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.mock.http.client.MockClientHttpRequest
import org.springframework.test.web.client.MockRestServiceServer
import org.springframework.test.web.client.match.MockRestRequestMatchers.header
import org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist
import org.springframework.test.web.client.match.MockRestRequestMatchers.method
import org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo
import org.springframework.test.web.client.response.MockRestResponseCreators.withException
import org.springframework.test.web.client.response.MockRestResponseCreators.withStatus
import org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess
import org.springframework.web.client.RestClient
import tools.jackson.databind.json.JsonMapper
import java.net.SocketTimeoutException
import java.net.URI

class EmailApiSenderTests {
    private val builder = RestClient.builder()
    private val server = MockRestServiceServer.bindTo(builder).build()
    private val client = builder.build()
    private val mapper = JsonMapper.builder().build()
    private val properties = AccountMailProperties(enabled = true, from = "sender@example.test")

    @Test
    fun `mailpit uses its HTTP schema without leaking a configured Brevo key`() {
        val configured = properties.copy(brevo = BrevoApiProperties("test-brevo-key"))
        server.expect(requestTo("http://localhost:8025/api/v1/send"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("Content-Type", "application/json"))
            .andExpect(headerDoesNotExist("api-key"))
            .andExpect { request ->
                val body = mapper.readTree((request as MockClientHttpRequest).bodyAsString)
                assertEquals("sender@example.test", body["From"]["Email"].asText())
                assertEquals("recipient@example.test", body["To"][0]["Email"].asText())
                assertEquals("Verify your Family Tree email", body["Subject"].asText())
                assertTrue(body["Text"].asText().contains("http://localhost:5173/verify-email#token=test-token"))
                assertFalse(request.bodyAsString.contains("test-brevo-key"))
            }
            .andRespond(withSuccess("{\"ID\":\"accepted\"}", MediaType.APPLICATION_JSON))
        AccountMailService(EmailApiSender(client, configured), configured, AuthProperties(jwtSecret = ""))
            .sendEmailVerification("recipient@example.test", "test-token")
        server.verify()
    }

    @Test
    fun `brevo uses its HTTPS endpoint API key header and escaped HTML plus plain text`() {
        val configured = properties.copy(provider = MailProvider.BREVO, brevo = BrevoApiProperties("test-brevo-key"))
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("api-key", "test-brevo-key"))
            .andExpect { request ->
                val body = mapper.readTree((request as MockClientHttpRequest).bodyAsString)
                assertEquals("sender@example.test", body["sender"]["email"].asText())
                assertEquals("recipient@example.test", body["to"][0]["email"].asText())
                assertEquals("Subject", body["subject"].asText())
                assertEquals("Text <script>&\nnext line", body["textContent"].asText())
                assertTrue(body["htmlContent"].asText().contains("&lt;script&gt;&amp;"))
                assertFalse(request.bodyAsString.contains("test-brevo-key"))
            }
            .andRespond(withStatus(HttpStatus.CREATED).body("{\"messageId\":\"accepted\"}"))
        EmailApiSender(client, configured).send("recipient@example.test", "Subject", "Text <script>&\nnext line")
        server.verify()
    }

    @Test
    fun `disabled email delivery makes no HTTP requests including for an unconfigured Brevo account`() {
        val configured = properties.copy(enabled = false, provider = MailProvider.BREVO)
        val service = AccountMailService(EmailApiSender(client, configured), configured, AuthProperties(jwtSecret = ""))
        service.sendEmailVerification("recipient@example.test", "test-token")
        service.sendPasswordLink("recipient@example.test", "test-token", requestedChange = true)
        server.verify()
    }

    @Test
    fun `provider rejection is not retried and its body is not exposed`() {
        server.expect(requestTo("http://localhost:8025/api/v1/send"))
            .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).body("private-token private-api-key"))
        val exception = assertThrows<EmailDeliveryException> {
            EmailApiSender(client, properties).send("recipient@example.test", "Subject", "Text")
        }
        assertEquals("Account email delivery is temporarily unavailable", exception.message)
        assertNull(exception.cause)
        server.verify()
    }

    @Test
    fun `redirect responses fail instead of forwarding message content or credentials`() {
        server.expect(requestTo("http://localhost:8025/api/v1/send"))
            .andRespond(withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("https://other.example.test")))
        assertThrows<EmailDeliveryException> {
            EmailApiSender(client, properties).send("recipient@example.test", "Subject", "Text")
        }
        server.verify()
    }

    @Test
    fun `network timeouts return a safe error without leaking transport details`() {
        server.expect(requestTo("http://localhost:8025/api/v1/send"))
            .andRespond(withException(SocketTimeoutException("private-token private-api-key")))
        val exception = assertThrows<EmailDeliveryException> {
            EmailApiSender(client, properties).send("recipient@example.test", "Subject", "Text")
        }
        assertNull(exception.cause)
        assertFalse(exception.toString().contains("private-"))
        server.verify()
    }

    @Test
    fun `provider configuration binds from environment settings and redacts the API key`() {
        ApplicationContextRunner().withInitializer(ConfigDataApplicationContextInitializer())
            .withUserConfiguration(MailPropertiesConfiguration::class.java)
            .withPropertyValues("MAIL_PROVIDER=brevo", "BREVO_API_KEY=test-brevo-key", "MAIL_API_TIMEOUT=3s")
            .run { context ->
                assertNull(context.startupFailure)
                val bound = context.getBean(AccountMailProperties::class.java)
                assertEquals(MailProvider.BREVO, bound.provider)
                assertEquals("test-brevo-key", bound.brevo.apiKey)
                assertEquals(3L, bound.timeout.seconds)
                assertFalse(bound.toString().contains("test-brevo-key"))
            }
    }

    @Test
    fun `live Brevo delivery requires a key and credentials cannot appear in Mailpit URLs`() {
        assertThrows<IllegalArgumentException> { properties.copy(provider = MailProvider.BREVO) }
        assertThrows<IllegalArgumentException> {
            properties.copy(mailpit = MailpitApiProperties(URI.create("http://user:password@localhost/api/v1/send")))
        }
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(AccountMailProperties::class)
    class MailPropertiesConfiguration
}
